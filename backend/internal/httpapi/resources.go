package httpapi

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	identitysdk "github.com/domainry/domainry-identity-sdk"
	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
)

const maximumRequestBytes = 1 << 20

type resourceDefinition struct {
	objectKey    string
	searchFields []string
	derive       func(map[string]any) error
}

var resources = map[string]resourceDefinition{
	"devices": {
		objectKey:    "device_registration",
		searchFields: []string{"display_name", "installation_id", "key_fingerprint"},
	},
	"role-modules": {
		objectKey:    "role_module_release",
		searchFields: []string{"module_key", "name", "profession", "module_version"},
		derive: func(fields map[string]any) error {
			moduleKey, _ := fields["module_key"].(string)
			version, _ := fields["module_version"].(string)
			if strings.TrimSpace(moduleKey) == "" || strings.TrimSpace(version) == "" {
				return errors.New("module_key and module_version are required")
			}
			fields["release_key"] = strings.TrimSpace(moduleKey) + "@" + strings.TrimSpace(version)
			return nil
		},
	},
	"client-policies": {
		objectKey:    "client_policy",
		searchFields: []string{"policy_key", "name", "client_surface"},
	},
	"enterprise-settings": {
		objectKey:    "enterprise_setting",
		searchFields: []string{"setting_key", "enterprise_name"},
	},
	"asset-bindings": {
		objectKey:    "asset_binding",
		searchFields: []string{"binding_key", "asset_type", "source_owner", "resource_id"},
	},
	"code-message-bindings": {
		objectKey:    "code_message_binding",
		searchFields: []string{"service_subject_id", "source", "workspace_id"},
		derive: func(fields map[string]any) error {
			serviceSubjectID, subjectPresent := fields["service_subject_id"].(string)
			source, sourcePresent := fields["source"].(string)
			workspaceID, workspacePresent := fields["workspace_id"].(string)
			if !subjectPresent && !sourcePresent && !workspacePresent {
				delete(fields, "binding_key")
				return nil
			}
			serviceSubjectID = strings.TrimSpace(serviceSubjectID)
			source = strings.TrimSpace(source)
			workspaceID = strings.TrimSpace(workspaceID)
			if serviceSubjectID == "" || source == "" || workspaceID == "" {
				return errors.New("service_subject_id, source and workspace_id must be supplied together")
			}
			if source != "agent" && source != "automation" && source != "integration" {
				return errors.New("source is invalid")
			}
			fields["service_subject_id"] = serviceSubjectID
			fields["source"] = source
			fields["workspace_id"] = workspaceID
			fields["binding_key"] = fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(serviceSubjectID+"\x00"+source+"\x00"+workspaceID)))
			return nil
		},
	},
}

func (application *handler) list(response http.ResponseWriter, request *http.Request) {
	definition, ok := resources[request.PathValue("resource")]
	if !ok {
		writeError(response, request, http.StatusNotFound, "console.resource_not_found", nil)
		return
	}
	page := boundedInteger(request.URL.Query().Get("page"), 1, 1, 100000)
	pageSize := boundedInteger(request.URL.Query().Get("page_size"), 20, 1, 100)
	result, err := application.engine.List(request.Context(), definition.objectKey, runtimeengine.Query{
		Page: page, PageSize: pageSize, Search: strings.TrimSpace(request.URL.Query().Get("search")),
		SearchFields: definition.searchFields, Sorts: []runtimeengine.Sort{{Field: "updated_at", Direction: "desc"}},
	})
	if err != nil {
		writeEngineError(response, request, err)
		return
	}
	items := make([]map[string]any, 0, len(result.Items))
	for _, record := range result.Items {
		items = append(items, flatten(record))
	}
	writeJSON(response, http.StatusOK, map[string]any{
		"items": items, "page": result.Page, "page_size": result.PageSize,
		"total": result.Total, "has_next": result.HasNext,
	})
}

func (application *handler) create(response http.ResponseWriter, request *http.Request) {
	definition, fields, ok := application.mutationInput(response, request)
	if !ok {
		return
	}
	if definition.objectKey == "device_registration" {
		if err := prepareDeviceRegistration(fields); err != nil {
			writeError(response, request, http.StatusBadRequest, "console.device_registration_invalid", nil)
			return
		}
	}
	key := strings.TrimSpace(request.Header.Get("Idempotency-Key"))
	if key == "" {
		writeError(response, request, http.StatusBadRequest, "console.idempotency_key_required", nil)
		return
	}
	if application.idempotent == nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.idempotent_engine_unavailable", nil)
		return
	}
	record, replayed, err := application.idempotent.CreateRecordIdempotent(request.Context(), definition.objectKey, fields, key)
	if err != nil {
		writeEngineError(response, request, err)
		return
	}
	if replayed {
		response.Header().Set("Idempotency-Replayed", "true")
	}
	writeJSON(response, http.StatusCreated, flatten(record))
}

func (application *handler) update(response http.ResponseWriter, request *http.Request) {
	definition, fields, ok := application.mutationInput(response, request)
	if !ok {
		return
	}
	if definition.objectKey == "device_registration" {
		if err := application.prepareDeviceUpdate(request, fields); err != nil {
			writeError(response, request, http.StatusForbidden, "console.device_update_denied", nil)
			return
		}
	}
	key := strings.TrimSpace(request.Header.Get("Idempotency-Key"))
	expected := strings.Trim(strings.TrimSpace(request.Header.Get("If-Match")), `"`)
	if key == "" || expected == "" {
		writeError(response, request, http.StatusBadRequest, "console.idempotency_and_version_required", nil)
		return
	}
	if application.idempotent == nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.idempotent_engine_unavailable", nil)
		return
	}
	fields["expected_updated_at"] = expected
	record, err := application.idempotent.UpdateRecordIdempotent(request.Context(), definition.objectKey, request.PathValue("recordID"), fields, key)
	if err != nil {
		writeEngineError(response, request, err)
		return
	}
	writeJSON(response, http.StatusOK, flatten(record))
}

type deviceRegistrationProof struct {
	IssuedAt  int64  `json:"issued_at"`
	Signature string `json:"signature"`
}

type deviceRegistrationPayload struct {
	DisplayName    string `json:"displayName"`
	Platform       string `json:"platform"`
	InstallationID string `json:"installationId"`
	KeyFingerprint string `json:"keyFingerprint"`
	PublicKey      string `json:"publicKey"`
}

func prepareDeviceRegistration(fields map[string]any) error {
	payload := deviceRegistrationPayload{
		DisplayName:    stringField(fields, "display_name"),
		Platform:       stringField(fields, "platform"),
		InstallationID: stringField(fields, "installation_id"),
		KeyFingerprint: stringField(fields, "key_fingerprint"),
		PublicKey:      stringField(fields, "public_key"),
	}
	proofValue, ok := fields["proof"]
	if !ok {
		return errors.New("proof is required")
	}
	proofBytes, err := json.Marshal(proofValue)
	if err != nil {
		return err
	}
	var proof deviceRegistrationProof
	if err := json.Unmarshal(proofBytes, &proof); err != nil {
		return err
	}
	if payload.DisplayName == "" || payload.InstallationID == "" || payload.PublicKey == "" || payload.KeyFingerprint == "" {
		return errors.New("device identity fields are required")
	}
	if payload.Platform != "desktop" && payload.Platform != "mobile" && payload.Platform != "web" {
		return errors.New("device platform is invalid")
	}
	observedAt := time.Now()
	issuedAt := time.UnixMilli(proof.IssuedAt)
	if proof.IssuedAt <= 0 || issuedAt.Before(observedAt.Add(-5*time.Minute)) || issuedAt.After(observedAt.Add(30*time.Second)) {
		return errors.New("device proof is outside its allowed lifetime")
	}
	publicKey, err := base64.RawURLEncoding.DecodeString(payload.PublicKey)
	if err != nil || len(publicKey) != ed25519.PublicKeySize {
		return errors.New("device public key is invalid")
	}
	digest := sha256.Sum256(publicKey)
	if payload.KeyFingerprint != fmt.Sprintf("sha256:%x", digest) {
		return errors.New("device key fingerprint does not match public key")
	}
	signature, err := base64.RawURLEncoding.DecodeString(proof.Signature)
	if err != nil || len(signature) != ed25519.SignatureSize {
		return errors.New("device proof signature is invalid")
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	message := fmt.Sprintf("%s\ndomainry-console-device-registration-v1\n%d", encoded, proof.IssuedAt)
	if !ed25519.Verify(ed25519.PublicKey(publicKey), []byte(message), signature) {
		return errors.New("device proof signature is invalid")
	}
	delete(fields, "proof")
	delete(fields, "revoked_at")
	fields["trust_level"] = "registered"
	fields["last_seen_at"] = observedAt.UTC().Format(time.RFC3339Nano)
	return nil
}

func (application *handler) prepareDeviceUpdate(request *http.Request, fields map[string]any) error {
	for _, immutable := range []string{"platform", "installation_id", "key_fingerprint", "public_key"} {
		if _, present := fields[immutable]; present {
			return fmt.Errorf("%s is immutable", immutable)
		}
	}
	delete(fields, "proof")
	requestedTrust, changesTrust := fields["trust_level"]
	_, changesRevocation := fields["revoked_at"]
	if !changesTrust && !changesRevocation {
		return nil
	}
	principal, ok := identitysdk.PrincipalFromContext(request.Context())
	if !ok || !principal.Known {
		return errors.New("principal is required")
	}
	scopes, allowed := controlPermissionScopes(principal, "device_registration.update")
	if !allowed || !containsControlScope(scopes, "all") {
		return errors.New("only tenant device administrators can change trust")
	}
	record, err := application.engine.Get(request.Context(), "device_registration", request.PathValue("recordID"))
	if err != nil {
		return err
	}
	current, _ := record.Fields["trust_level"].(string)
	next, _ := requestedTrust.(string)
	if next == "" {
		next = current
	}
	if current == "revoked" || !validDeviceTrustTransition(current, next) {
		return errors.New("device trust transition is invalid")
	}
	if next == "revoked" {
		fields["revoked_at"] = time.Now().UTC().Format(time.RFC3339Nano)
	} else {
		delete(fields, "revoked_at")
	}
	return nil
}

func validDeviceTrustTransition(current, next string) bool {
	if current == next {
		return true
	}
	switch current {
	case "registered":
		return next == "trusted" || next == "restricted" || next == "revoked"
	case "trusted":
		return next == "restricted" || next == "revoked"
	case "restricted":
		return next == "trusted" || next == "revoked"
	default:
		return false
	}
}

func containsControlScope(scopes []controlDataScope, expected controlDataScope) bool {
	for _, scope := range scopes {
		if scope == expected {
			return true
		}
	}
	return false
}

func stringField(fields map[string]any, key string) string {
	value, _ := fields[key].(string)
	return strings.TrimSpace(value)
}

func (application *handler) remove(response http.ResponseWriter, request *http.Request) {
	definition, ok := resources[request.PathValue("resource")]
	if !ok {
		writeError(response, request, http.StatusNotFound, "console.resource_not_found", nil)
		return
	}
	key := strings.TrimSpace(request.Header.Get("Idempotency-Key"))
	expected := strings.Trim(strings.TrimSpace(request.Header.Get("If-Match")), `"`)
	if key == "" || expected == "" {
		writeError(response, request, http.StatusBadRequest, "console.idempotency_and_version_required", nil)
		return
	}
	if application.idempotent == nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.idempotent_engine_unavailable", nil)
		return
	}
	replayed, err := application.idempotent.DeleteRecordIdempotent(request.Context(), definition.objectKey, request.PathValue("recordID"), expected, key)
	if err != nil {
		writeEngineError(response, request, err)
		return
	}
	if replayed {
		response.Header().Set("Idempotency-Replayed", "true")
	}
	response.WriteHeader(http.StatusNoContent)
}

func (application *handler) mutationInput(response http.ResponseWriter, request *http.Request) (resourceDefinition, map[string]any, bool) {
	definition, ok := resources[request.PathValue("resource")]
	if !ok {
		writeError(response, request, http.StatusNotFound, "console.resource_not_found", nil)
		return resourceDefinition{}, nil, false
	}
	var fields map[string]any
	decoder := json.NewDecoder(io.LimitReader(request.Body, maximumRequestBytes+1))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&fields); err != nil || fields == nil {
		writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
		return resourceDefinition{}, nil, false
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
		return resourceDefinition{}, nil, false
	}
	delete(fields, "id")
	delete(fields, "created_at")
	delete(fields, "updated_at")
	delete(fields, "owner_user_id")
	delete(fields, "owner_user_name")
	if definition.derive != nil {
		if err := definition.derive(fields); err != nil {
			writeError(response, request, http.StatusBadRequest, "console.request_invalid", map[string]string{"reason": err.Error()})
			return resourceDefinition{}, nil, false
		}
	}
	return definition, fields, true
}

func flatten(record runtimeengine.Record) map[string]any {
	result := make(map[string]any, len(record.Fields)+6)
	for key, value := range record.Fields {
		result[key] = value
	}
	result["id"] = record.ID
	result["created_at"] = record.CreatedAt
	result["updated_at"] = record.UpdatedAt
	if record.OwnerUserID != "" {
		result["owner_user_id"] = record.OwnerUserID
	}
	if record.OwnerUserName != "" {
		result["owner_user_name"] = record.OwnerUserName
	}
	return result
}

func boundedInteger(value string, fallback, minimum, maximum int) int {
	parsed, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || parsed < minimum || parsed > maximum {
		return fallback
	}
	return parsed
}
