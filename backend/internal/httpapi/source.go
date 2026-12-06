package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	identitysdk "github.com/domainry/domainry-identity-sdk"
)

type sourceClient struct {
	endpoint  string
	tokenFile string
	http      *http.Client
}

type sourceRoute struct {
	source       string
	upstreamPath string
	mutating     bool
}

func sourceClientsFromEnvironment() map[string]sourceClient {
	return map[string]sourceClient{
		"guard":  newSourceClient("DOMAINRY_GUARD_ENDPOINT", "http://127.0.0.1:31930", "DOMAINRY_GUARD_TOKEN_FILE", "config/tokens/guard-console.token"),
		"model":  newSourceClient("DOMAINRY_MODEL_ENDPOINT", "http://127.0.0.1:31940", "DOMAINRY_MODEL_TOKEN_FILE", "config/tokens/model.token"),
		"usage":  newSourceClient("DOMAINRY_USAGE_ENDPOINT", "http://127.0.0.1:31941", "DOMAINRY_USAGE_TOKEN_FILE", "config/tokens/usage.token"),
		"secret": newSourceClient("DOMAINRY_SECRET_ENDPOINT", "http://127.0.0.1:31942", "DOMAINRY_SECRET_TOKEN_FILE", "config/tokens/secret.token"),
	}
}

func newSourceClient(endpointName, endpointFallback, tokenName, tokenFallback string) sourceClient {
	endpoint := strings.TrimRight(environment(endpointName, endpointFallback), "/")
	if parsed, err := url.Parse(endpoint); err != nil || parsed.Scheme == "" || parsed.Host == "" {
		endpoint = ""
	}
	return sourceClient{endpoint: endpoint, tokenFile: environment(tokenName, tokenFallback), http: &http.Client{Timeout: 8 * time.Second}}
}

func (application *handler) source(response http.ResponseWriter, request *http.Request) {
	principal, ok := identitysdk.PrincipalFromContext(request.Context())
	if !ok {
		writeError(response, request, http.StatusUnauthorized, "console.authentication_required", nil)
		return
	}
	route, ok := resolveSourceRoute(request.Method, request.PathValue("path"))
	if !ok {
		writeError(response, request, http.StatusNotFound, "console.source_route_not_found", nil)
		return
	}
	permission := "enterprise_setting.read"
	if route.mutating {
		permission = "enterprise_setting.update"
	}
	if !hasTenantWidePermission(principal, permission) {
		writeError(response, request, http.StatusForbidden, "console.source_permission_denied", map[string]string{"permission": permission})
		return
	}
	client, ok := application.sources[route.source]
	if !ok || client.endpoint == "" {
		writeError(response, request, http.StatusServiceUnavailable, "console.source_unavailable", map[string]string{"source": route.source})
		return
	}
	upstreamURL := client.endpoint + route.upstreamPath
	var body io.Reader
	if route.mutating {
		input, valid := sourceInput(response, request)
		if !valid {
			return
		}
		input["tenant_id"] = principal.TenantID
		content, err := json.Marshal(input)
		if err != nil {
			writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
			return
		}
		body = bytes.NewReader(content)
	} else {
		query := url.Values{"tenant_id": []string{principal.TenantID}}
		if route.source == "usage" && strings.HasSuffix(route.upstreamPath, "/usage-ledger") {
			query.Set("limit", strconv.Itoa(boundedInteger(request.URL.Query().Get("limit"), 100, 1, 500)))
		}
		if route.source == "usage" && strings.HasSuffix(route.upstreamPath, "/usage-ledger/export") {
			for _, key := range []string{"from", "to"} {
				if value := strings.TrimSpace(request.URL.Query().Get(key)); value != "" {
					query.Set(key, value)
				}
			}
		}
		upstreamURL += "?" + query.Encode()
	}
	token, err := client.token()
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.source_credential_unavailable", map[string]string{"source": route.source})
		return
	}
	upstream, err := http.NewRequestWithContext(request.Context(), request.Method, upstreamURL, body)
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.source_unavailable", map[string]string{"source": route.source})
		return
	}
	upstream.Header.Set("Authorization", "Bearer "+token)
	upstream.Header.Set("Accept", "application/json")
	if route.mutating {
		upstream.Header.Set("Content-Type", "application/json")
		upstream.Header.Set("Idempotency-Key", strings.TrimSpace(request.Header.Get("Idempotency-Key")))
	}
	result, err := client.http.Do(upstream)
	if err != nil {
		writeError(response, request, http.StatusServiceUnavailable, "console.source_unavailable", map[string]string{"source": route.source})
		return
	}
	defer result.Body.Close()
	if result.StatusCode >= 200 && result.StatusCode < 300 && route.source == "usage" && strings.HasSuffix(route.upstreamPath, "/usage-ledger/export") {
		response.Header().Set("Content-Type", result.Header.Get("Content-Type"))
		response.Header().Set("Content-Disposition", result.Header.Get("Content-Disposition"))
		response.WriteHeader(result.StatusCode)
		_, _ = io.Copy(response, result.Body)
		return
	}
	content, err := io.ReadAll(io.LimitReader(result.Body, 4<<20))
	if err != nil {
		writeError(response, request, http.StatusBadGateway, "console.source_response_invalid", map[string]string{"source": route.source})
		return
	}
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		var failure struct {
			Error string `json:"error"`
		}
		_ = json.Unmarshal(content, &failure)
		code := "console.source_request_failed"
		if strings.TrimSpace(failure.Error) != "" {
			code = route.source + "." + strings.TrimSpace(failure.Error)
		}
		writeError(response, request, result.StatusCode, code, map[string]string{"source": route.source})
		return
	}
	if result.Header.Get("Idempotency-Replayed") == "true" {
		response.Header().Set("Idempotency-Replayed", "true")
	}
	var payload any
	if err := json.Unmarshal(content, &payload); err != nil {
		writeError(response, request, http.StatusBadGateway, "console.source_response_invalid", map[string]string{"source": route.source})
		return
	}
	writeJSON(response, result.StatusCode, payload)
}

func hasTenantWidePermission(principal identitysdk.Principal, permission string) bool {
	if !principal.HasPermission(permission) || principal.AccessBundle == nil {
		return false
	}
	separator := strings.LastIndexByte(permission, '.')
	if separator <= 0 || separator == len(permission)-1 {
		return false
	}
	resource, action := permission[:separator], permission[separator+1:]
	for _, policy := range principal.AccessBundle.DataPolicies {
		if strings.TrimSpace(string(policy.Resource)) != resource || strings.TrimSpace(string(policy.Action)) != action || policy.Effect != identitysdk.EffectAllow {
			continue
		}
		for _, scope := range policy.DataScopes {
			if scope == identitysdk.DataScopeAll {
				return true
			}
		}
	}
	return false
}

func resolveSourceRoute(method, path string) (sourceRoute, bool) {
	parts := strings.Split(strings.Trim(strings.TrimSpace(path), "/"), "/")
	if len(parts) < 2 || len(parts) > 4 {
		return sourceRoute{}, false
	}
	source, resource := parts[0], parts[1]
	if method == http.MethodGet && len(parts) == 2 {
		switch source + "/" + resource {
		case "model/models":
			return sourceRoute{source: source, upstreamPath: "/v1/models"}, true
		case "model/policies":
			return sourceRoute{source: source, upstreamPath: "/v1/model-policies"}, true
		case "usage/budgets":
			return sourceRoute{source: source, upstreamPath: "/v1/budgets"}, true
		case "usage/ledger":
			return sourceRoute{source: source, upstreamPath: "/v1/usage-ledger"}, true
		case "usage/analytics":
			return sourceRoute{source: source, upstreamPath: "/v1/usage-analytics"}, true
		case "secret/secrets":
			return sourceRoute{source: source, upstreamPath: "/v1/secrets"}, true
		}
	}
	if method == http.MethodPost && len(parts) == 2 {
		switch source + "/" + resource {
		case "model/models":
			return sourceRoute{source: source, upstreamPath: "/v1/models", mutating: true}, true
		case "model/policies":
			return sourceRoute{source: source, upstreamPath: "/v1/model-policies", mutating: true}, true
		case "usage/budgets":
			return sourceRoute{source: source, upstreamPath: "/v1/budgets", mutating: true}, true
		case "secret/secrets":
			return sourceRoute{source: source, upstreamPath: "/v1/secrets", mutating: true}, true
		}
	}
	if method == http.MethodGet && len(parts) == 3 {
		switch source + "/" + resource + "/" + parts[2] {
		case "usage/ledger/export":
			return sourceRoute{source: source, upstreamPath: "/v1/usage-ledger/export"}, true
		}
	}
	if len(parts) == 3 && method == http.MethodPut {
		id := url.PathEscape(parts[2])
		switch source + "/" + resource {
		case "model/models":
			return sourceRoute{source: source, upstreamPath: "/v1/models/" + id, mutating: true}, true
		case "model/policies":
			return sourceRoute{source: source, upstreamPath: "/v1/model-policies/" + id, mutating: true}, true
		case "usage/budgets":
			return sourceRoute{source: source, upstreamPath: "/v1/budgets/" + id, mutating: true}, true
		}
	}
	if len(parts) == 4 && method == http.MethodPost {
		id, action := url.PathEscape(parts[2]), parts[3]
		switch source + "/" + resource + "/" + action {
		case "model/models/status":
			return sourceRoute{source: source, upstreamPath: "/v1/models/" + id + "/status", mutating: true}, true
		case "model/policies/status":
			return sourceRoute{source: source, upstreamPath: "/v1/model-policies/" + id + "/status", mutating: true}, true
		case "usage/budgets/status":
			return sourceRoute{source: source, upstreamPath: "/v1/budgets/" + id + "/status", mutating: true}, true
		case "secret/secrets/rotate":
			return sourceRoute{source: source, upstreamPath: "/v1/secrets/" + id + "/rotate", mutating: true}, true
		case "secret/secrets/revoke":
			return sourceRoute{source: source, upstreamPath: "/v1/secrets/" + id + "/revoke", mutating: true}, true
		}
	}
	return sourceRoute{}, false
}

func sourceInput(response http.ResponseWriter, request *http.Request) (map[string]any, bool) {
	if strings.TrimSpace(request.Header.Get("Idempotency-Key")) == "" {
		writeError(response, request, http.StatusBadRequest, "console.idempotency_key_required", nil)
		return nil, false
	}
	var input map[string]any
	decoder := json.NewDecoder(io.LimitReader(request.Body, maximumRequestBytes+1))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || input == nil {
		writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
		return nil, false
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		writeError(response, request, http.StatusBadRequest, "console.request_invalid", nil)
		return nil, false
	}
	return input, true
}

func (client sourceClient) token() (string, error) {
	path := strings.TrimSpace(client.tokenFile)
	if path == "" {
		return "", errors.New("token file is required")
	}
	if !filepath.IsAbs(path) {
		path = filepath.Clean(path)
	}
	information, err := os.Stat(path)
	if err != nil || !information.Mode().IsRegular() {
		return "", errors.New("token file permissions are invalid")
	}
	permissions := information.Mode().Perm()
	if permissions != 0o400 && permissions != 0o600 && permissions != 0o440 && permissions != 0o640 {
		return "", errors.New("token file permissions are invalid")
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	token := strings.TrimSpace(string(content))
	if len(token) < 32 {
		return "", errors.New("token is too short")
	}
	return token, nil
}

func environment(name, fallback string) string {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		return fallback
	}
	return value
}
