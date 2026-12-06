package httpapi

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"sort"
	"strings"
	"time"

	"github.com/domainry/domainry-console/backend/internal/codeevents"
	identitysdk "github.com/domainry/domainry-identity-sdk"
)

const (
	controlPrincipalVersion  = "domainry-control-principal-v2"
	controlPrincipalAudience = "domainry-code-control"
	controlPrincipalHeader   = "X-Domainry-User-Context"
	maximumCodeRequestBytes  = 1 << 20
)

type codeControlClient struct {
	endpoint *url.URL
	key      []byte
	http     *http.Client
	err      error
}

type controlDataScope string

type controlDeviceAssertion struct {
	DeviceID       string `json:"deviceId"`
	Platform       string `json:"platform"`
	Trust          string `json:"trust"`
	KeyFingerprint string `json:"keyFingerprint"`
	PublicKey      string `json:"publicKey"`
}

type controlServiceAssertion struct {
	SubjectID string `json:"subjectId"`
	Source    string `json:"source"`
}

type controlPermissionGrant struct {
	Permission string             `json:"permission"`
	DataScopes []controlDataScope `json:"dataScopes"`
}

type controlPrincipalContext struct {
	ContractVersion     string                   `json:"contractVersion"`
	Issuer              string                   `json:"issuer"`
	Audience            string                   `json:"audience"`
	TenantID            string                   `json:"tenantId"`
	UserID              string                   `json:"userId"`
	RoleKey             string                   `json:"roleKey"`
	AuthorizationRev    string                   `json:"authorizationRevision"`
	OrganizationID      string                   `json:"organizationId"`
	OrganizationScopeID []string                 `json:"organizationScopeIds"`
	Capabilities        []string                 `json:"capabilities"`
	Device              *controlDeviceAssertion  `json:"device,omitempty"`
	Service             *controlServiceAssertion `json:"service,omitempty"`
	Grant               controlPermissionGrant   `json:"grant"`
	RequestID           string                   `json:"requestId"`
	RequestMethod       string                   `json:"requestMethod"`
	RequestTarget       string                   `json:"requestTarget"`
	IssuedAt            int64                    `json:"issuedAt"`
	ExpiresAt           int64                    `json:"expiresAt"`
}

func codeControlClientFromEnvironment() codeControlClient {
	client := codeControlClient{http: &http.Client{Timeout: 45 * time.Second}}
	endpoint := strings.TrimSpace(os.Getenv("DOMAINRY_CODE_CONTROL_ENDPOINT"))
	keyFile := strings.TrimSpace(os.Getenv("DOMAINRY_CODE_CONTEXT_KEY_FILE"))
	if endpoint == "" || keyFile == "" {
		client.err = errors.New("DOMAINRY_CODE_CONTROL_ENDPOINT and DOMAINRY_CODE_CONTEXT_KEY_FILE are required")
		return client
	}
	parsed, err := url.Parse(endpoint)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		client.err = errors.New("DOMAINRY_CODE_CONTROL_ENDPOINT is invalid")
		return client
	}
	encoded, err := os.ReadFile(keyFile)
	if err != nil {
		client.err = err
		return client
	}
	key, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(string(encoded)))
	if err != nil || len(key) != 32 {
		client.err = errors.New("DOMAINRY_CODE_CONTEXT_KEY_FILE must contain a 32-byte base64url key")
		return client
	}
	client.endpoint = parsed
	client.key = key
	return client
}

func (application *handler) codeControl(response http.ResponseWriter, request *http.Request) {
	if application.code.err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.code_control_unavailable", nil)
		return
	}
	principal, ok := identitysdk.PrincipalFromContext(request.Context())
	if !ok || !principal.Known {
		writeError(response, request, http.StatusUnauthorized, "auth.unauthenticated", nil)
		return
	}
	controlPath, permission, ok := codeControlRoute(request.Method, request.PathValue("path"))
	if !ok {
		writeError(response, request, http.StatusNotFound, "console.code_route_not_found", nil)
		return
	}
	if !principal.HasPermission(permission) {
		writeError(response, request, http.StatusForbidden, "auth.permission_denied", nil)
		return
	}
	scopes, ok := controlPermissionScopes(principal, permission)
	if !ok {
		writeError(response, request, http.StatusForbidden, "auth.data_scope_denied", nil)
		return
	}
	device, ok := application.controlDevice(response, request, principal)
	if !ok {
		return
	}
	if controlRequiresTrustedDevice(permission) && device.Trust != "trusted" {
		writeError(response, request, http.StatusForbidden, "console.trusted_device_required", nil)
		return
	}
	body, err := io.ReadAll(io.LimitReader(request.Body, maximumCodeRequestBytes+1))
	if err != nil || len(body) > maximumCodeRequestBytes {
		writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
		return
	}
	target := controlPath
	if request.URL.RawQuery != "" {
		target += "?" + request.URL.RawQuery
	}
	now := time.Now()
	contextToken, err := application.code.sign(controlPrincipalContext{
		ContractVersion: controlPrincipalVersion, Issuer: "domainry-console", Audience: controlPrincipalAudience,
		TenantID: principal.TenantID, UserID: principal.UserID, RoleKey: principal.RoleKey,
		AuthorizationRev: principal.AuthorizationRevision, OrganizationID: principal.OrgID,
		OrganizationScopeID: append([]string(nil), principal.OrgScopeIDs...), Capabilities: canonicalCapabilities(append(append([]string(nil), principal.Permissions...), permission)), Device: &device,
		Grant:     controlPermissionGrant{Permission: permission, DataScopes: scopes},
		RequestID: requestID(), RequestMethod: request.Method, RequestTarget: target,
		IssuedAt: now.UnixMilli(), ExpiresAt: now.Add(2 * time.Minute).UnixMilli(),
	})
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.code_context_failed", nil)
		return
	}
	upstreamURL := *application.code.endpoint
	upstreamURL.Path = path.Join(strings.TrimSuffix(upstreamURL.Path, "/"), controlPath)
	upstreamURL.RawQuery = request.URL.RawQuery
	upstream, err := http.NewRequestWithContext(request.Context(), request.Method, upstreamURL.String(), bytes.NewReader(body))
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.code_request_failed", nil)
		return
	}
	upstream.Header.Set(controlPrincipalHeader, contextToken)
	if value := strings.TrimSpace(request.Header.Get("Content-Type")); value != "" {
		upstream.Header.Set("Content-Type", value)
	}
	if value := strings.TrimSpace(request.Header.Get("Idempotency-Key")); value != "" {
		upstream.Header.Set("Idempotency-Key", value)
	}
	result, err := application.code.http.Do(upstream)
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.code_control_unavailable", nil)
		return
	}
	defer result.Body.Close()
	for _, name := range []string{"Content-Type", "Cache-Control", "Idempotency-Replayed"} {
		if value := result.Header.Get(name); value != "" {
			response.Header().Set(name, value)
		}
	}
	response.Header().Set("X-Content-Type-Options", "nosniff")
	response.WriteHeader(result.StatusCode)
	_, _ = io.Copy(response, result.Body)
}

func (application *handler) controlDevice(response http.ResponseWriter, request *http.Request, principal identitysdk.Principal) (controlDeviceAssertion, bool) {
	deviceID := strings.TrimSpace(request.Header.Get("X-Domainry-Device-ID"))
	if deviceID == "" {
		writeError(response, request, http.StatusBadRequest, "console.device_id_required", nil)
		return controlDeviceAssertion{}, false
	}
	device, err := application.engine.Get(request.Context(), "device_registration", deviceID)
	if err != nil || device.OwnerUserID != principal.UserID {
		writeError(response, request, http.StatusForbidden, "console.device_not_owned", nil)
		return controlDeviceAssertion{}, false
	}
	trust, _ := device.Fields["trust_level"].(string)
	if trust != "registered" && trust != "trusted" {
		writeError(response, request, http.StatusForbidden, "console.device_not_active", nil)
		return controlDeviceAssertion{}, false
	}
	publicKey, _ := device.Fields["public_key"].(string)
	fingerprint, _ := device.Fields["key_fingerprint"].(string)
	platform, _ := device.Fields["platform"].(string)
	if strings.TrimSpace(publicKey) == "" || strings.TrimSpace(fingerprint) == "" ||
		(platform != "desktop" && platform != "web" && platform != "mobile") {
		writeError(response, request, http.StatusForbidden, "console.device_key_missing", nil)
		return controlDeviceAssertion{}, false
	}
	return controlDeviceAssertion{DeviceID: device.ID, Platform: platform, Trust: trust, KeyFingerprint: fingerprint, PublicKey: publicKey}, true
}

func (client codeControlClient) sign(context controlPrincipalContext) (string, error) {
	payload, err := json.Marshal(context)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, client.key)
	_, _ = mac.Write([]byte(encoded))
	return encoded + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

func (application *handler) ProjectCodeSession(ctx context.Context, projection codeevents.SessionProjection) error {
	if application.code.err != nil {
		return application.code.err
	}
	var usageReference any
	if projection.UsageReference != "" {
		usageReference = projection.UsageReference
	}
	body, err := json.Marshal(map[string]any{
		"sessionId": projection.SessionID, "workspaceId": projection.WorkspaceID, "status": projection.Status,
		"lastRunId": projection.LastRunID, "usageReference": usageReference, "lastRunAt": projection.LastRunAt,
	})
	if err != nil {
		return err
	}
	const target = "/v1/session-index"
	now := time.Now()
	contextToken, err := application.code.sign(controlPrincipalContext{
		ContractVersion: controlPrincipalVersion, Issuer: "domainry-console", Audience: controlPrincipalAudience,
		TenantID: projection.TenantID, UserID: projection.RecipientUserID, RoleKey: projection.RecipientRole,
		AuthorizationRev: "runtime-code-event", OrganizationID: projection.OrganizationID,
		Capabilities: []string{"code.sessions.upsert"},
		Service:      &controlServiceAssertion{SubjectID: "runtime_" + projection.WorkspaceID, Source: "runtime"},
		Grant:        controlPermissionGrant{Permission: "code.sessions.upsert", DataScopes: []controlDataScope{"owner"}},
		RequestID:    requestID(), RequestMethod: http.MethodPost, RequestTarget: target,
		IssuedAt: now.UnixMilli(), ExpiresAt: now.Add(2 * time.Minute).UnixMilli(),
	})
	if err != nil {
		return err
	}
	upstreamURL := *application.code.endpoint
	upstreamURL.Path = path.Join(strings.TrimSuffix(upstreamURL.Path, "/"), target)
	upstream, err := http.NewRequestWithContext(ctx, http.MethodPost, upstreamURL.String(), bytes.NewReader(body))
	if err != nil {
		return err
	}
	upstream.Header.Set(controlPrincipalHeader, contextToken)
	upstream.Header.Set("Content-Type", "application/json")
	upstream.Header.Set("Idempotency-Key", projection.SourceEventID)
	result, err := application.code.http.Do(upstream)
	if err != nil {
		return err
	}
	defer result.Body.Close()
	if result.StatusCode < http.StatusOK || result.StatusCode >= http.StatusMultipleChoices {
		failure, _ := io.ReadAll(io.LimitReader(result.Body, 16<<10))
		return fmt.Errorf("Code Control SessionIndex projection failed (%d): %s", result.StatusCode, strings.TrimSpace(string(failure)))
	}
	return nil
}

func controlPermissionScopes(principal identitysdk.Principal, permission string) ([]controlDataScope, bool) {
	if principal.AccessBundle == nil {
		return nil, false
	}
	seen := map[controlDataScope]bool{}
	for _, policy := range principal.AccessBundle.DataPolicies {
		key := strings.TrimSpace(string(policy.Resource)) + "." + strings.TrimSpace(string(policy.Action))
		if key != permission {
			continue
		}
		if policy.Effect == identitysdk.EffectDeny {
			return nil, false
		}
		if policy.Effect != identitysdk.EffectAllow || !emptyIdentityPredicate(policy.Predicate) {
			continue
		}
		for _, scope := range policy.DataScopes {
			switch scope {
			case identitysdk.DataScopeAll, identitysdk.DataScopeOwner, identitysdk.DataScopeOrg, identitysdk.DataScopeOrgChild, identitysdk.DataScopeTargetOrg:
				seen[controlDataScope(scope)] = true
			}
		}
	}
	values := []controlDataScope{"all", "owner", "org", "org_child", "target_org"}
	result := make([]controlDataScope, 0, len(seen))
	for _, value := range values {
		if seen[value] {
			result = append(result, value)
		}
	}
	return result, len(result) != 0
}

func emptyIdentityPredicate(predicate identitysdk.Predicate) bool {
	return strings.TrimSpace(predicate.Fact) == "" && len(predicate.Path) == 0 && predicate.Operator == "" && predicate.Value == nil && len(predicate.All) == 0 && len(predicate.Any) == 0 && predicate.Not == nil
}

func controlRequiresTrustedDevice(permission string) bool {
	switch permission {
	case "code.git_provider_connections.create", "code.environments.create", "code.workspaces.manage", "code.snapshots.create", "code.snapshots.delete", "code.approvals.resolve":
		return true
	default:
		return false
	}
}

func codeControlRoute(method, value string) (string, string, bool) {
	value = strings.Trim(value, "/")
	if value == "" || strings.Contains(value, "..") {
		return "", "", false
	}
	segments := strings.Split(value, "/")
	if len(segments) < 2 || segments[0] != "v1" {
		return "", "", false
	}
	permission := ""
	switch segments[1] {
	case "config":
		if method == http.MethodGet && len(segments) == 2 {
			permission = "code.control_config.get"
		}
	case "nodes":
		if method == http.MethodGet && len(segments) == 2 {
			permission = "code.nodes.list"
		}
	case "git-provider-connections":
		if len(segments) == 2 && method == http.MethodGet {
			permission = "code.git_provider_connections.list"
		}
		if len(segments) == 2 && method == http.MethodPost {
			permission = "code.git_provider_connections.create"
		}
		if len(segments) == 3 && method == http.MethodGet {
			permission = "code.git_provider_connections.get"
		}
	case "repository-bindings":
		if len(segments) == 2 && method == http.MethodGet {
			permission = "code.repository_bindings.list"
		}
		if len(segments) == 2 && method == http.MethodPost {
			permission = "code.repository_bindings.create"
		}
		if len(segments) == 3 && method == http.MethodGet {
			permission = "code.repository_bindings.get"
		}
	case "environment-blueprints":
		if len(segments) == 2 && method == http.MethodGet {
			permission = "code.environment_blueprints.list"
		}
		if len(segments) == 2 && method == http.MethodPost {
			permission = "code.environment_blueprints.create"
		}
		if len(segments) == 5 && segments[3] == "versions" && method == http.MethodGet {
			permission = "code.environment_blueprints.get"
		}
	case "environments":
		if len(segments) == 2 && method == http.MethodGet {
			permission = "code.environments.list"
		}
		if len(segments) == 2 && method == http.MethodPost {
			permission = "code.environments.create"
		}
		if len(segments) == 3 && method == http.MethodGet {
			permission = "code.environments.get"
		}
	case "session-index":
		if len(segments) == 2 && method == http.MethodGet {
			permission = "code.sessions.list"
		}
		if len(segments) == 2 && method == http.MethodPost {
			permission = "code.sessions.upsert"
		}
		if len(segments) == 3 && method == http.MethodGet {
			permission = "code.sessions.get"
		}
	case "workspaces":
		if len(segments) == 3 && segments[2] == "command" && method == http.MethodPost {
			permission = "code.workspaces.manage"
		}
		if len(segments) == 4 && segments[3] == "connection" && method == http.MethodGet {
			permission = "code.connections.get"
		}
		if len(segments) == 4 && segments[3] == "conversation-context" && method == http.MethodGet {
			permission = "code.agent.prompt"
		}
		if len(segments) == 4 && segments[3] == "snapshots" && method == http.MethodGet {
			permission = "code.snapshots.list"
		}
		if len(segments) == 4 && segments[3] == "snapshots" && method == http.MethodPost {
			permission = "code.snapshots.create"
		}
		if len(segments) == 5 && segments[3] == "snapshots" && method == http.MethodGet {
			permission = "code.snapshots.get"
		}
		if len(segments) == 5 && segments[3] == "snapshots" && method == http.MethodDelete {
			permission = "code.snapshots.delete"
		}
		if len(segments) == 6 && segments[3] == "approvals" && segments[5] == "resolve" && method == http.MethodPost {
			permission = "code.approvals.resolve"
		}
	}
	if permission == "" {
		return "", "", false
	}
	return "/" + value, permission, true
}

func requestID() string {
	buffer := make([]byte, 16)
	if _, err := rand.Read(buffer); err == nil {
		return "request_" + hex.EncodeToString(buffer)
	}
	return "request_" + hex.EncodeToString([]byte(time.Now().Format(time.RFC3339Nano)))
}

func canonicalCapabilities(values []string) []string {
	capabilities := append([]string(nil), values...)
	for index := range capabilities {
		capabilities[index] = strings.TrimSpace(capabilities[index])
	}
	sort.Strings(capabilities)
	result := capabilities[:0]
	for _, capability := range capabilities {
		if capability == "" || (len(result) > 0 && result[len(result)-1] == capability) {
			continue
		}
		result = append(result, capability)
	}
	return result
}
