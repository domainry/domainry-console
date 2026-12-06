package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	identitysdk "github.com/domainry/domainry-identity-sdk"
)

const guardReviewContractVersion = "conversation-message-security-review-v1"

type guardRoute struct {
	permission string
	upstream   string
	write      bool
	trusted    bool
	kind       string
	resourceID string
}

type guardEvidence struct {
	DecisionID           string `json:"decision_id"`
	FindingID            string `json:"finding_id"`
	TenantID             string `json:"tenant_id"`
	SessionID            string `json:"session_id"`
	ConversationRevision string `json:"conversation_revision"`
	MessageID            string `json:"message_id"`
	MessageDigest        string `json:"message_digest"`
	AttachmentDigest     string `json:"attachment_digest"`
	ContextDigest        string `json:"context_digest"`
}

func (application *handler) guardControl(response http.ResponseWriter, request *http.Request) {
	principal, ok := identitysdk.PrincipalFromContext(request.Context())
	if !ok || !principal.Known {
		writeError(response, request, http.StatusUnauthorized, "auth.unauthenticated", nil)
		return
	}
	route, ok := resolveGuardRoute(request.Method, request.PathValue("path"))
	if !ok {
		writeError(response, request, http.StatusNotFound, "console.guard_route_not_found", nil)
		return
	}
	if !hasTenantWidePermission(principal, route.permission) {
		writeError(response, request, http.StatusForbidden, "auth.permission_denied", map[string]string{"permission": route.permission})
		return
	}
	device, ok := application.controlDevice(response, request, principal)
	if !ok {
		return
	}
	if route.trusted && device.Trust != "trusted" {
		writeError(response, request, http.StatusForbidden, "console.trusted_device_required", nil)
		return
	}
	client, ok := application.sources["guard"]
	if !ok || client.endpoint == "" {
		writeError(response, request, http.StatusServiceUnavailable, "console.guard_unavailable", nil)
		return
	}

	var input map[string]any
	if route.write {
		var valid bool
		input, valid = sourceInput(response, request)
		if !valid {
			return
		}
	}
	upstreamPath, payload, ok := application.prepareGuardRequest(response, request, client, principal, route, input)
	if !ok {
		return
	}
	status, content, ok := application.doGuardRequest(response, request, client, request.Method, upstreamPath, payload)
	if !ok {
		return
	}
	if (route.kind == "finding_get" || route.kind == "decision_get") && !guardPayloadBelongsToTenant(content, principal.TenantID) {
		writeError(response, request, http.StatusNotFound, "guard.evidence_not_found", nil)
		return
	}
	var result any
	if err := json.Unmarshal(content, &result); err != nil {
		writeError(response, request, http.StatusBadGateway, "console.guard_response_invalid", nil)
		return
	}
	writeJSON(response, status, result)
}

func (application *handler) prepareGuardRequest(response http.ResponseWriter, request *http.Request, client sourceClient, principal identitysdk.Principal, route guardRoute, input map[string]any) (string, map[string]any, bool) {
	switch route.kind {
	case "policy_list", "detector_list":
		return route.upstream + "?" + url.Values{"tenant_id": []string{principal.TenantID}}.Encode(), nil, true
	case "finding_list":
		status := strings.TrimSpace(request.URL.Query().Get("status"))
		if status == "" {
			status = "pending"
		}
		if status != "pending" && status != "reviewed" && status != "all" {
			writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
			return "", nil, false
		}
		limit := boundedInteger(request.URL.Query().Get("limit"), 50, 1, 100)
		query := url.Values{"tenant_id": []string{principal.TenantID}, "status": []string{status}, "limit": []string{strconv.Itoa(limit)}}
		return route.upstream + "?" + query.Encode(), nil, true
	case "policy_create", "detector_create":
		input["tenant_id"] = principal.TenantID
		input["actor_id"] = principal.UserID
		return route.upstream, input, true
	case "policy_activate", "detector_activate":
		if !application.guardReleaseBelongsToTenant(response, request, client, route.kind, route.resourceID, principal.TenantID) {
			return "", nil, false
		}
		return route.upstream, map[string]any{"rollout_percentage": input["rollout_percentage"], "actor_id": principal.UserID}, true
	case "policy_deactivate", "detector_deactivate":
		if !application.guardReleaseBelongsToTenant(response, request, client, route.kind, route.resourceID, principal.TenantID) {
			return "", nil, false
		}
		return route.upstream, map[string]any{"actor_id": principal.UserID}, true
	case "finding_review":
		finding, ok := application.guardEvidence(response, request, client, "/v1/security-findings/"+url.PathEscape(route.resourceID), principal.TenantID)
		if !ok {
			return "", nil, false
		}
		return route.upstream, map[string]any{
			"contract_version":      guardReviewContractVersion,
			"idempotency_key":       strings.TrimSpace(request.Header.Get("Idempotency-Key")),
			"tenant_id":             principal.TenantID,
			"finding_id":            finding.FindingID,
			"session_id":            finding.SessionID,
			"conversation_revision": finding.ConversationRevision,
			"message_id":            finding.MessageID,
			"message_digest":        finding.MessageDigest,
			"attachment_digest":     finding.AttachmentDigest,
			"context_digest":        finding.ContextDigest,
			"outcome":               input["outcome"], "reason": input["reason"], "actor_id": principal.UserID,
		}, true
	case "feedback_create":
		decisionID := strings.TrimSpace(stringValue(input["decision_id"]))
		if decisionID == "" {
			writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
			return "", nil, false
		}
		decision, ok := application.guardEvidence(response, request, client, "/v1/conversation-message-decisions/"+url.PathEscape(decisionID), principal.TenantID)
		if !ok {
			return "", nil, false
		}
		return route.upstream, map[string]any{
			"contract_version": guardReviewContractVersion,
			"idempotency_key":  strings.TrimSpace(request.Header.Get("Idempotency-Key")),
			"tenant_id":        principal.TenantID, "decision_id": decision.DecisionID,
			"session_id": decision.SessionID, "message_id": decision.MessageID,
			"message_digest": decision.MessageDigest, "kind": input["kind"], "actor_id": principal.UserID,
		}, true
	default:
		return route.upstream, nil, true
	}
}

func (application *handler) guardReleaseBelongsToTenant(response http.ResponseWriter, request *http.Request, client sourceClient, kind, releaseID, tenantID string) bool {
	resource := "policy-releases"
	if strings.HasPrefix(kind, "detector_") {
		resource = "detector-releases"
	}
	status, content, ok := application.doGuardRequest(response, request, client, http.MethodGet, "/v1/"+resource+"?"+url.Values{"tenant_id": []string{tenantID}}.Encode(), nil)
	if !ok {
		return false
	}
	if status != http.StatusOK {
		return false
	}
	var list struct {
		Items []struct {
			Definition struct {
				ReleaseID string `json:"release_id"`
				TenantID  string `json:"tenant_id"`
			} `json:"definition"`
		} `json:"items"`
	}
	if json.Unmarshal(content, &list) != nil {
		writeError(response, request, http.StatusBadGateway, "console.guard_response_invalid", nil)
		return false
	}
	for _, item := range list.Items {
		if item.Definition.ReleaseID == releaseID && item.Definition.TenantID == tenantID {
			return true
		}
	}
	writeError(response, request, http.StatusNotFound, "guard.release_not_found", nil)
	return false
}

func (application *handler) guardEvidence(response http.ResponseWriter, request *http.Request, client sourceClient, upstreamPath, tenantID string) (guardEvidence, bool) {
	_, content, ok := application.doGuardRequest(response, request, client, http.MethodGet, upstreamPath, nil)
	if !ok {
		return guardEvidence{}, false
	}
	var evidence guardEvidence
	if json.Unmarshal(content, &evidence) != nil || evidence.TenantID != tenantID {
		writeError(response, request, http.StatusNotFound, "guard.evidence_not_found", nil)
		return guardEvidence{}, false
	}
	return evidence, true
}

func (application *handler) doGuardRequest(response http.ResponseWriter, request *http.Request, client sourceClient, method, upstreamPath string, input map[string]any) (int, []byte, bool) {
	token, err := client.token()
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.guard_credential_unavailable", nil)
		return 0, nil, false
	}
	var body io.Reader
	if input != nil {
		content, err := json.Marshal(input)
		if err != nil {
			writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
			return 0, nil, false
		}
		body = bytes.NewReader(content)
	}
	upstream, err := http.NewRequestWithContext(request.Context(), method, client.endpoint+upstreamPath, body)
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.guard_unavailable", nil)
		return 0, nil, false
	}
	upstream.Header.Set("Authorization", "Bearer "+token)
	upstream.Header.Set("Accept", "application/json")
	if input != nil {
		upstream.Header.Set("Content-Type", "application/json")
	}
	result, err := client.http.Do(upstream)
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.guard_unavailable", nil)
		return 0, nil, false
	}
	defer result.Body.Close()
	content, err := io.ReadAll(io.LimitReader(result.Body, 4<<20))
	if err != nil {
		writeError(response, request, http.StatusBadGateway, "console.guard_response_invalid", nil)
		return 0, nil, false
	}
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		var failure struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		}
		_ = json.Unmarshal(content, &failure)
		code := strings.TrimSpace(failure.Code)
		if code == "" {
			code = "console.guard_request_failed"
		}
		writeError(response, request, result.StatusCode, code, nil)
		return 0, nil, false
	}
	return result.StatusCode, content, true
}

func guardPayloadBelongsToTenant(content []byte, tenantID string) bool {
	var payload struct {
		TenantID string `json:"tenant_id"`
	}
	return json.Unmarshal(content, &payload) == nil && payload.TenantID == tenantID
}

func stringValue(value any) string {
	text, _ := value.(string)
	return text
}

func resolveGuardRoute(method, value string) (guardRoute, bool) {
	segments := strings.Split(strings.Trim(strings.TrimSpace(value), "/"), "/")
	if len(segments) == 0 || segments[0] == "" {
		return guardRoute{}, false
	}
	for _, segment := range segments {
		if segment == "" || segment == "." || segment == ".." {
			return guardRoute{}, false
		}
	}
	resource := segments[0]
	if len(segments) == 1 {
		switch resource {
		case "policies":
			if method == http.MethodGet {
				return guardRoute{permission: "guard.policies.list", upstream: "/v1/policy-releases", kind: "policy_list"}, true
			}
			if method == http.MethodPost {
				return guardRoute{permission: "guard.policies.create", upstream: "/v1/policy-releases", write: true, kind: "policy_create"}, true
			}
		case "detectors":
			if method == http.MethodGet {
				return guardRoute{permission: "guard.detectors.list", upstream: "/v1/detector-releases", kind: "detector_list"}, true
			}
			if method == http.MethodPost {
				return guardRoute{permission: "guard.detectors.create", upstream: "/v1/detector-releases", write: true, kind: "detector_create"}, true
			}
		case "findings":
			if method == http.MethodGet {
				return guardRoute{permission: "guard.findings.list", upstream: "/v1/security-findings", kind: "finding_list"}, true
			}
		case "feedback":
			if method == http.MethodPost {
				return guardRoute{permission: "guard.feedback.create", upstream: "/v1/security-feedback", write: true, kind: "feedback_create"}, true
			}
		}
	}
	if len(segments) == 2 && method == http.MethodGet {
		id := url.PathEscape(segments[1])
		if resource == "findings" {
			return guardRoute{permission: "guard.findings.get", upstream: "/v1/security-findings/" + id, kind: "finding_get", resourceID: segments[1]}, true
		}
		if resource == "decisions" {
			return guardRoute{permission: "guard.decisions.get", upstream: "/v1/conversation-message-decisions/" + id, kind: "decision_get", resourceID: segments[1]}, true
		}
	}
	if len(segments) == 3 && method == http.MethodPost {
		id, action := url.PathEscape(segments[1]), segments[2]
		if resource == "findings" && action == "review" {
			return guardRoute{permission: "guard.findings.review", upstream: "/v1/security-findings/" + id + "/review", write: true, trusted: true, kind: "finding_review", resourceID: segments[1]}, true
		}
		if (resource == "policies" || resource == "detectors") && (action == "activate" || action == "deactivate") {
			prefix, noun := "/v1/policy-releases/", "policy"
			if resource == "detectors" {
				prefix, noun = "/v1/detector-releases/", "detector"
			}
			return guardRoute{permission: "guard." + resource + "." + action, upstream: prefix + id + "/" + action, write: true, trusted: true, kind: noun + "_" + action, resourceID: segments[1]}, true
		}
	}
	return guardRoute{}, false
}
