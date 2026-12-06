package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"
	"sync"
	"time"

	actioncontract "github.com/domainry/domainry-foundation/action"
	"github.com/domainry/domainry-foundation/modulehttp"
	identitysdk "github.com/domainry/domainry-identity-sdk"
	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
)

const ServiceConversationContractVersion = "domainry-console-service-conversation-v1"

type serviceConversationSource struct {
	key              string
	accessRoute      string
	sessionRoute     string
	roleKey          string
	accessActionKey  string
	sessionActionKey string
}

var serviceConversationSources = []serviceConversationSource{
	{
		key: "agent", roleKey: "service_agent",
		accessActionKey: "console.code_messages.agent", sessionActionKey: "console.code_message_sessions.agent",
		accessRoute: "/console-code-messages/v1/agent/workspaces/{workspaceID}/access", sessionRoute: "/console-code-messages/v1/agent/workspaces/{workspaceID}/sessions/{sessionID}",
	},
	{
		key: "automation", roleKey: "service_automation",
		accessActionKey: "console.code_messages.automation", sessionActionKey: "console.code_message_sessions.automation",
		accessRoute: "/console-code-messages/v1/automation/workspaces/{workspaceID}/access", sessionRoute: "/console-code-messages/v1/automation/workspaces/{workspaceID}/sessions/{sessionID}",
	},
	{
		key: "integration", roleKey: "service_integration",
		accessActionKey: "console.code_messages.integration", sessionActionKey: "console.code_message_sessions.integration",
		accessRoute: "/console-code-messages/v1/integration/workspaces/{workspaceID}/access", sessionRoute: "/console-code-messages/v1/integration/workspaces/{workspaceID}/sessions/{sessionID}",
	},
}

func ServiceConversationActions() []actioncontract.ActionDefinition {
	actions := make([]actioncontract.ActionDefinition, 0, len(serviceConversationSources)*2)
	for _, source := range serviceConversationSources {
		actions = append(actions, actioncontract.ActionDefinition{
			Key: source.accessActionKey, Owner: "module:console-code-messages", SourceKind: "module_http",
			CapabilityKey: "console.code_messages", CapabilityLabel: "编码消息转交", OperationKey: source.key, OperationLabel: "签发" + source.key + "消息上下文", Label: "签发可信编码消息上下文",
			Exposures:     []actioncontract.Exposure{actioncontract.ExposurePublic},
			Authorization: actioncontract.Authorization{Strategy: actioncontract.AuthorizationAuthenticated},
			Permission: serviceConversationPermission(
				source.accessActionKey, "console.code_messages", source.key, "签发可信编码消息上下文",
			),
			HTTP:        &actioncontract.HTTPBinding{Method: http.MethodGet, RouteTemplate: source.accessRoute},
			EffectClass: actioncontract.EffectRead, RiskLevel: actioncontract.RiskMedium, IdempotencyDecision: "not_applicable",
			AuditClass: "conversation_admission", AuditEvent: source.accessActionKey, LifecycleStatus: actioncontract.LifecycleActive,
		}, actioncontract.ActionDefinition{
			Key: source.sessionActionKey, Owner: "module:console-code-messages", SourceKind: "module_http",
			CapabilityKey: "console.code_messages", CapabilityLabel: "编码消息转交", OperationKey: source.key, OperationLabel: "查看" + source.key + "编码会话状态", Label: "查看已绑定 Workspace 的编码会话状态",
			Exposures:     []actioncontract.Exposure{actioncontract.ExposurePublic},
			Authorization: actioncontract.Authorization{Strategy: actioncontract.AuthorizationAuthenticated},
			Permission: serviceConversationPermission(
				source.sessionActionKey, "console.code_message_sessions", source.key, "查看已绑定 Workspace 的编码会话状态",
			),
			HTTP:        &actioncontract.HTTPBinding{Method: http.MethodGet, RouteTemplate: source.sessionRoute},
			EffectClass: actioncontract.EffectRead, RiskLevel: actioncontract.RiskLow, IdempotencyDecision: "not_applicable",
			AuditClass: "conversation_status", AuditEvent: source.sessionActionKey, LifecycleStatus: actioncontract.LifecycleActive,
		})
	}
	return actions
}

func serviceConversationPermission(key, resource, operation, label string) *actioncontract.PermissionDefinition {
	return &actioncontract.PermissionDefinition{
		Key: key, Owner: "module:console-code-messages", ModuleKey: "code", GroupKey: "code_messages",
		ResourceKey: resource, OperationKey: operation, Label: label, Category: "编码环境",
		GrantMode: actioncontract.PermissionGrantDirect, ScopeKind: actioncontract.PermissionScopeNone,
		DefaultLocale: "zh-CN", LifecycleStatus: actioncontract.LifecycleActive,
	}
}

type serviceConversationAdapter struct {
	bindings *ServiceConversationBindings
	code     codeControlClient
	routes   []modulehttp.Route
	router   http.Handler
}

func NewServiceConversationAdapter(bindings *ServiceConversationBindings) (modulehttp.Adapter, error) {
	if bindings == nil {
		return nil, fmt.Errorf("Code message bindings are required")
	}
	code := codeControlClientFromEnvironment()
	actions := ServiceConversationActions()
	routes := make([]modulehttp.Route, 0, len(actions))
	router := http.NewServeMux()
	adapter := &serviceConversationAdapter{bindings: bindings, code: code}
	for _, action := range actions {
		route, err := modulehttp.RouteFromAction(action)
		if err != nil {
			return nil, err
		}
		routes = append(routes, route)
	}
	for _, source := range serviceConversationSources {
		router.HandleFunc(http.MethodGet+" "+source.accessRoute, func(writer http.ResponseWriter, request *http.Request) {
			adapter.issue(writer, request, source)
		})
		router.HandleFunc(http.MethodGet+" "+source.sessionRoute, func(writer http.ResponseWriter, request *http.Request) {
			adapter.session(writer, request, source)
		})
	}
	adapter.routes = routes
	adapter.router = router
	return adapter, nil
}

func (*serviceConversationAdapter) ContractVersion() string { return modulehttp.ContractVersion }
func (*serviceConversationAdapter) Owner() string           { return "console-code-messages" }
func (*serviceConversationAdapter) Name() string            { return "service_conversation_access" }
func (adapter *serviceConversationAdapter) Routes() []modulehttp.Route {
	return append([]modulehttp.Route(nil), adapter.routes...)
}
func (adapter *serviceConversationAdapter) Handler() http.Handler { return adapter.router }

type serviceConversationAccess struct {
	ContractVersion     string          `json:"contract_version"`
	WorkspaceID         string          `json:"workspace_id"`
	Source              string          `json:"source"`
	Connection          json.RawMessage `json:"connection"`
	ConversationContext json.RawMessage `json:"conversation_context"`
}

func (adapter *serviceConversationAdapter) issue(writer http.ResponseWriter, request *http.Request, source serviceConversationSource) {
	principal, workspaceID, ok := adapter.authorize(writer, request, source)
	if !ok {
		return
	}
	access, err := adapter.code.issueServiceConversationAccess(request.Context(), principal, workspaceID, source)
	if err != nil {
		writeServiceConversationError(writer, http.StatusServiceUnavailable, "console.code_message_access_unavailable")
		return
	}
	writer.Header().Set("Content-Type", "application/json")
	writer.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(writer).Encode(access)
}

func (adapter *serviceConversationAdapter) authorize(writer http.ResponseWriter, request *http.Request, source serviceConversationSource) (identitysdk.Principal, string, bool) {
	identity, ok := identitysdk.RequestIdentityFromContext(request.Context())
	if !ok || !identity.Principal.Known || strings.TrimSpace(identity.Principal.TenantID) == "" || strings.TrimSpace(identity.Principal.UserID) == "" || strings.TrimSpace(identity.Principal.AuthorizationRevision) == "" {
		writeServiceConversationError(writer, http.StatusUnauthorized, "console.code_message_service_identity_required")
		return identitysdk.Principal{}, "", false
	}
	workspaceID := strings.TrimSpace(request.PathValue("workspaceID"))
	if workspaceID == "" || len(workspaceID) > 256 || strings.ContainsAny(workspaceID, "/?#") {
		writeServiceConversationError(writer, http.StatusBadRequest, "console.code_message_workspace_invalid")
		return identitysdk.Principal{}, "", false
	}
	authorized, err := adapter.bindings.Authorize(request.Context(), identity.Principal.UserID, source.key, workspaceID)
	if err != nil {
		writeServiceConversationError(writer, http.StatusServiceUnavailable, "console.code_message_binding_unavailable")
		return identitysdk.Principal{}, "", false
	}
	if !authorized {
		writeServiceConversationError(writer, http.StatusForbidden, "console.code_message_binding_required")
		return identitysdk.Principal{}, "", false
	}
	return identity.Principal, workspaceID, true
}

type serviceConversationSession struct {
	ContractVersion string `json:"contract_version"`
	WorkspaceID     string `json:"workspace_id"`
	SessionID       string `json:"session_id"`
	Status          string `json:"status"`
	LastRunID       string `json:"last_run_id,omitempty"`
	UpdatedAt       int64  `json:"updated_at"`
	LastRunAt       *int64 `json:"last_run_at,omitempty"`
}

func (adapter *serviceConversationAdapter) session(writer http.ResponseWriter, request *http.Request, source serviceConversationSource) {
	principal, workspaceID, ok := adapter.authorize(writer, request, source)
	if !ok {
		return
	}
	sessionID := strings.TrimSpace(request.PathValue("sessionID"))
	if sessionID == "" || len(sessionID) > 256 || strings.ContainsAny(sessionID, "/?#") {
		writeServiceConversationError(writer, http.StatusBadRequest, "console.code_message_session_invalid")
		return
	}
	session, err := adapter.code.serviceConversationSession(request.Context(), principal, workspaceID, sessionID, source)
	if err != nil {
		var failure *controlServiceRequestError
		if (errors.As(err, &failure) && failure.status >= http.StatusBadRequest && failure.status < http.StatusInternalServerError) || errors.Is(err, errServiceSessionWorkspaceMismatch) {
			writeServiceConversationError(writer, http.StatusNotFound, "console.code_message_session_not_found")
			return
		}
		writeServiceConversationError(writer, http.StatusServiceUnavailable, "console.code_message_session_unavailable")
		return
	}
	writer.Header().Set("Content-Type", "application/json")
	writer.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(writer).Encode(session)
}

type ServiceConversationBindings struct {
	mu     sync.RWMutex
	engine runtimeengine.Engine
}

func (bindings *ServiceConversationBindings) Bind(engine runtimeengine.Engine) error {
	if bindings == nil || engine == nil {
		return fmt.Errorf("Code message binding engine is required")
	}
	bindings.mu.Lock()
	bindings.engine = engine
	bindings.mu.Unlock()
	return nil
}

func (bindings *ServiceConversationBindings) Authorize(ctx context.Context, serviceSubjectID, source, workspaceID string) (bool, error) {
	if bindings == nil {
		return false, fmt.Errorf("Code message bindings are unavailable")
	}
	bindings.mu.RLock()
	engine := bindings.engine
	bindings.mu.RUnlock()
	if engine == nil {
		return false, fmt.Errorf("Code message bindings are unavailable")
	}
	page, err := engine.List(ctx, "code_message_binding", runtimeengine.Query{
		Page: 1, PageSize: 1,
		Filters: map[string]any{
			"service_subject_id": strings.TrimSpace(serviceSubjectID),
			"source":             strings.TrimSpace(source),
			"workspace_id":       strings.TrimSpace(workspaceID),
			"status":             "active",
		},
	})
	if err != nil {
		return false, err
	}
	return len(page.Items) == 1, nil
}

func (client codeControlClient) issueServiceConversationAccess(ctx context.Context, principal identitysdk.Principal, workspaceID string, source serviceConversationSource) (serviceConversationAccess, error) {
	if client.err != nil {
		return serviceConversationAccess{}, client.err
	}
	connectionTarget := "/v1/workspaces/" + workspaceID + "/connection"
	connection, err := client.serviceControlRequest(ctx, principal, source, http.MethodGet, connectionTarget, "code.connections.get")
	if err != nil {
		return serviceConversationAccess{}, err
	}
	conversationTarget := "/v1/workspaces/" + workspaceID + "/conversation-context"
	conversation, err := client.serviceControlRequest(ctx, principal, source, http.MethodGet, conversationTarget, "code.agent.prompt")
	if err != nil {
		return serviceConversationAccess{}, err
	}
	return serviceConversationAccess{
		ContractVersion:     ServiceConversationContractVersion,
		WorkspaceID:         workspaceID,
		Source:              source.key,
		Connection:          connection,
		ConversationContext: conversation,
	}, nil
}

var errServiceSessionWorkspaceMismatch = errors.New("Code Session belongs to another Workspace")

func (client codeControlClient) serviceConversationSession(ctx context.Context, principal identitysdk.Principal, workspaceID, sessionID string, source serviceConversationSource) (serviceConversationSession, error) {
	if client.err != nil {
		return serviceConversationSession{}, client.err
	}
	target := "/v1/session-index/" + sessionID
	body, err := client.serviceControlRequest(ctx, principal, source, http.MethodGet, target, "code.sessions.get")
	if err != nil {
		return serviceConversationSession{}, err
	}
	var index struct {
		WorkspaceID string `json:"workspaceId"`
		SessionID   string `json:"sessionId"`
		Status      string `json:"status"`
		LastRunID   string `json:"lastRunId"`
		UpdatedAt   int64  `json:"updatedAt"`
		LastRunAt   *int64 `json:"lastRunAt"`
	}
	if err := json.Unmarshal(body, &index); err != nil {
		return serviceConversationSession{}, fmt.Errorf("Code Control returned an invalid SessionIndex")
	}
	if index.WorkspaceID != workspaceID || index.SessionID != sessionID {
		return serviceConversationSession{}, errServiceSessionWorkspaceMismatch
	}
	switch index.Status {
	case "active", "idle", "closed", "failed":
	default:
		return serviceConversationSession{}, fmt.Errorf("Code Control returned an invalid SessionIndex status")
	}
	return serviceConversationSession{
		ContractVersion: ServiceConversationContractVersion,
		WorkspaceID:     workspaceID, SessionID: sessionID, Status: index.Status, LastRunID: index.LastRunID,
		UpdatedAt: index.UpdatedAt, LastRunAt: index.LastRunAt,
	}, nil
}

type controlServiceRequestError struct {
	status int
}

func (failure *controlServiceRequestError) Error() string {
	return fmt.Sprintf("Code Control rejected service request with status %d", failure.status)
}

func (client codeControlClient) serviceControlRequest(ctx context.Context, principal identitysdk.Principal, source serviceConversationSource, method, target, permission string) (json.RawMessage, error) {
	now := time.Now()
	contextToken, err := client.sign(controlPrincipalContext{
		ContractVersion:  controlPrincipalVersion,
		Issuer:           "domainry-console",
		Audience:         controlPrincipalAudience,
		TenantID:         principal.TenantID,
		UserID:           principal.UserID,
		RoleKey:          source.roleKey,
		AuthorizationRev: principal.AuthorizationRevision,
		Capabilities:     []string{permission},
		Service:          &controlServiceAssertion{SubjectID: principal.UserID, Source: source.key},
		Grant:            controlPermissionGrant{Permission: permission, DataScopes: []controlDataScope{"all"}},
		RequestID:        requestID(),
		RequestMethod:    method,
		RequestTarget:    target,
		IssuedAt:         now.UnixMilli(),
		ExpiresAt:        now.Add(2 * time.Minute).UnixMilli(),
	})
	if err != nil {
		return nil, err
	}
	upstreamURL := *client.endpoint
	upstreamURL.Path = path.Join(strings.TrimSuffix(upstreamURL.Path, "/"), target)
	upstream, err := http.NewRequestWithContext(ctx, method, upstreamURL.String(), nil)
	if err != nil {
		return nil, err
	}
	upstream.Header.Set(controlPrincipalHeader, contextToken)
	result, err := client.http.Do(upstream)
	if err != nil {
		return nil, err
	}
	defer result.Body.Close()
	body, err := io.ReadAll(io.LimitReader(result.Body, maximumCodeRequestBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maximumCodeRequestBytes {
		return nil, fmt.Errorf("Code Control response exceeds the allowed size")
	}
	if result.StatusCode < http.StatusOK || result.StatusCode >= http.StatusMultipleChoices {
		return nil, &controlServiceRequestError{status: result.StatusCode}
	}
	if !json.Valid(body) {
		return nil, fmt.Errorf("Code Control returned invalid JSON")
	}
	return json.RawMessage(body), nil
}

func writeServiceConversationError(writer http.ResponseWriter, status int, code string) {
	writer.Header().Set("Content-Type", "application/json")
	writer.Header().Set("Cache-Control", "no-store")
	writer.WriteHeader(status)
	_ = json.NewEncoder(writer).Encode(map[string]string{"code": code})
}

var _ modulehttp.Adapter = (*serviceConversationAdapter)(nil)
