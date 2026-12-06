package codeevents

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	actioncontract "github.com/domainry/domainry-foundation/action"
	"github.com/domainry/domainry-foundation/modulehttp"
	identitysdk "github.com/domainry/domainry-identity-sdk"
	notificationsdk "github.com/domainry/domainry-notification-sdk"
	notificationcontract "github.com/domainry/domainry-notification-sdk/contract"
)

const (
	ContractVersion = "domainry-console-code-event-v1"
	Owner           = "console-code-events"
	ActionKey       = "console.code_events.publish"
	RoutePath       = "/console-code-events/v1/events"
)

type Bridge struct {
	mu               sync.RWMutex
	publisher        notificationsdk.Publisher
	sessionProjector SessionProjector
}

type SessionProjection struct {
	SourceEventID   string
	TenantID        string
	OrganizationID  string
	RecipientUserID string
	RecipientRole   string
	WorkspaceID     string
	SessionID       string
	Status          string
	LastRunID       string
	LastRunAt       int64
	UsageReference  string
}

type SessionProjector interface {
	ProjectCodeSession(context.Context, SessionProjection) error
}

func (bridge *Bridge) Bind(publisher notificationsdk.Publisher) error {
	if bridge == nil || publisher == nil {
		return fmt.Errorf("Notification publisher is required")
	}
	bridge.mu.Lock()
	bridge.publisher = publisher
	bridge.mu.Unlock()
	return nil
}

func (bridge *Bridge) BindSessionProjector(projector SessionProjector) error {
	if bridge == nil || projector == nil {
		return fmt.Errorf("Code Session projector is required")
	}
	bridge.mu.Lock()
	bridge.sessionProjector = projector
	bridge.mu.Unlock()
	return nil
}

func (bridge *Bridge) Publish(ctx context.Context, intent notificationcontract.NotificationIntent) (notificationcontract.NotificationEvent, bool, error) {
	if bridge == nil {
		return notificationcontract.NotificationEvent{}, false, fmt.Errorf("Notification publisher is unavailable")
	}
	bridge.mu.RLock()
	publisher := bridge.publisher
	bridge.mu.RUnlock()
	if publisher == nil {
		return notificationcontract.NotificationEvent{}, false, fmt.Errorf("Notification publisher is unavailable")
	}
	return publisher.PublishIntent(ctx, intent)
}

func (bridge *Bridge) ProjectSession(ctx context.Context, projection SessionProjection) error {
	if bridge == nil {
		return fmt.Errorf("Code Session projector is unavailable")
	}
	bridge.mu.RLock()
	projector := bridge.sessionProjector
	bridge.mu.RUnlock()
	if projector == nil {
		return fmt.Errorf("Code Session projector is unavailable")
	}
	return projector.ProjectCodeSession(ctx, projection)
}

func Action() actioncontract.ActionDefinition {
	return actioncontract.ActionDefinition{
		Key: ActionKey, Owner: "module:" + Owner, SourceKind: "module_http",
		CapabilityKey: "console.code_events", CapabilityLabel: "编码事件", OperationKey: "publish", OperationLabel: "发布编码事件", Label: "发布编码生命周期事件",
		Exposures:     []actioncontract.Exposure{actioncontract.ExposurePublic},
		Authorization: actioncontract.Authorization{Strategy: actioncontract.AuthorizationAuthenticated},
		Permission: &actioncontract.PermissionDefinition{
			Key: ActionKey, Owner: "module:" + Owner, ModuleKey: "code", GroupKey: "code_events",
			ResourceKey: "console.code_events", OperationKey: "publish", Label: "发布编码生命周期事件", Category: "编码环境",
			GrantMode: actioncontract.PermissionGrantDirect, ScopeKind: actioncontract.PermissionScopeNone,
			DefaultLocale: "zh-CN", LifecycleStatus: actioncontract.LifecycleActive,
		},
		HTTP:        &actioncontract.HTTPBinding{Method: http.MethodPost, RouteTemplate: RoutePath},
		EffectClass: actioncontract.EffectWrite, RiskLevel: actioncontract.RiskMedium, IdempotencyDecision: "source_event_id",
		AuditClass: "code_lifecycle", AuditEvent: ActionKey, LifecycleStatus: actioncontract.LifecycleActive,
	}
}

type Adapter struct {
	bridge         *Bridge
	sessionURLBase *url.URL
	routes         []modulehttp.Route
	router         http.Handler
}

func NewAdapter(bridge *Bridge) (*Adapter, error) {
	route, err := modulehttp.RouteFromAction(Action())
	if err != nil {
		return nil, err
	}
	sessionURLBase := strings.TrimSpace(os.Getenv("DOMAINRY_CODE_SESSION_PUBLIC_URL"))
	if sessionURLBase == "" {
		sessionURLBase = "http://localhost:31800/"
	}
	parsedSessionURL, err := url.Parse(sessionURLBase)
	if err != nil || parsedSessionURL.Scheme != "http" && parsedSessionURL.Scheme != "https" || parsedSessionURL.Host == "" {
		return nil, fmt.Errorf("DOMAINRY_CODE_SESSION_PUBLIC_URL must be an absolute HTTP URL")
	}
	adapter := &Adapter{bridge: bridge, sessionURLBase: parsedSessionURL, routes: []modulehttp.Route{route}}
	router := http.NewServeMux()
	router.HandleFunc("POST "+RoutePath, adapter.publish)
	adapter.router = router
	return adapter, nil
}

func (*Adapter) ContractVersion() string { return modulehttp.ContractVersion }
func (*Adapter) Owner() string           { return Owner }
func (*Adapter) Name() string            { return "code_lifecycle_events" }
func (adapter *Adapter) Routes() []modulehttp.Route {
	return append([]modulehttp.Route(nil), adapter.routes...)
}
func (adapter *Adapter) Handler() http.Handler { return adapter.router }

type PublishRequest struct {
	ContractVersion string `json:"contract_version"`
	SourceEventID   string `json:"source_event_id"`
	EventType       string `json:"event_type"`
	OrganizationID  string `json:"organization_id"`
	RecipientUserID string `json:"recipient_user_id"`
	RecipientRole   string `json:"recipient_role"`
	WorkspaceID     string `json:"workspace_id"`
	SessionID       string `json:"session_id"`
	SessionName     string `json:"session_name"`
	RunID           string `json:"run_id"`
	ApprovalID      string `json:"approval_id,omitempty"`
	ApprovalKind    string `json:"approval_kind,omitempty"`
	ErrorCode       string `json:"error_code,omitempty"`
	OccurredAt      string `json:"occurred_at"`
}

func (request PublishRequest) normalized(tenantID string) (PublishRequest, time.Time, error) {
	request.ContractVersion = strings.TrimSpace(request.ContractVersion)
	request.SourceEventID = strings.TrimSpace(request.SourceEventID)
	request.EventType = strings.TrimSpace(request.EventType)
	request.OrganizationID = strings.TrimSpace(request.OrganizationID)
	request.RecipientUserID = strings.TrimSpace(request.RecipientUserID)
	request.RecipientRole = strings.TrimSpace(request.RecipientRole)
	request.WorkspaceID = strings.TrimSpace(request.WorkspaceID)
	request.SessionID = strings.TrimSpace(request.SessionID)
	request.SessionName = strings.TrimSpace(request.SessionName)
	request.RunID = strings.TrimSpace(request.RunID)
	request.ApprovalID = strings.TrimSpace(request.ApprovalID)
	request.ApprovalKind = strings.TrimSpace(request.ApprovalKind)
	request.ErrorCode = strings.TrimSpace(request.ErrorCode)
	request.OccurredAt = strings.TrimSpace(request.OccurredAt)
	if request.ContractVersion != ContractVersion || strings.TrimSpace(tenantID) == "" || request.SourceEventID == "" || request.OrganizationID == "" || request.RecipientUserID == "" || request.RecipientRole == "" || request.WorkspaceID == "" || request.SessionID == "" || request.RunID == "" {
		return PublishRequest{}, time.Time{}, fmt.Errorf("code event is incomplete")
	}
	switch request.EventType {
	case "code.run.created", "code.run.completed", "code.run.cancelled":
	case "code.run.failed":
		if request.ErrorCode == "" {
			return PublishRequest{}, time.Time{}, fmt.Errorf("failed code event requires error_code")
		}
	case "code.approval.requested":
		if request.ApprovalID == "" || request.ApprovalKind == "" {
			return PublishRequest{}, time.Time{}, fmt.Errorf("approval code event is incomplete")
		}
	default:
		return PublishRequest{}, time.Time{}, fmt.Errorf("code event type is unsupported")
	}
	occurredAt, err := time.Parse(time.RFC3339Nano, request.OccurredAt)
	if err != nil {
		return PublishRequest{}, time.Time{}, fmt.Errorf("code event occurred_at is invalid")
	}
	return request, occurredAt, nil
}

func (request PublishRequest) projection(tenantID string) (SessionProjection, error) {
	request, occurredAt, err := request.normalized(tenantID)
	if err != nil {
		return SessionProjection{}, err
	}
	status := "active"
	usageReference := ""
	if request.EventType == "code.run.completed" || request.EventType == "code.run.cancelled" {
		status = "idle"
		usageReference = "usage-ledger:run=" + request.RunID
	} else if request.EventType == "code.run.failed" {
		status = "failed"
		usageReference = "usage-ledger:run=" + request.RunID
	}
	return SessionProjection{
		SourceEventID: request.SourceEventID, TenantID: strings.TrimSpace(tenantID), OrganizationID: request.OrganizationID,
		RecipientUserID: request.RecipientUserID, RecipientRole: request.RecipientRole, WorkspaceID: request.WorkspaceID,
		SessionID: request.SessionID, Status: status, LastRunID: request.RunID, LastRunAt: occurredAt.UnixMilli(), UsageReference: usageReference,
	}, nil
}

func (request PublishRequest) intent(tenantID string, sessionURLBase *url.URL) (notificationcontract.NotificationIntent, error) {
	request, _, err := request.normalized(tenantID)
	if err != nil {
		return notificationcontract.NotificationIntent{}, err
	}
	if request.SessionName == "" {
		request.SessionName = request.SessionID
	}
	severity := ""
	switch request.EventType {
	case "code.run.completed":
		severity = "info"
	case "code.run.cancelled":
		severity = "info"
	case "code.run.failed":
		severity = "critical"
		if request.ErrorCode == "" {
			return notificationcontract.NotificationIntent{}, fmt.Errorf("failed code event requires error_code")
		}
	case "code.approval.requested":
		severity = "warning"
		if request.ApprovalID == "" || request.ApprovalKind == "" {
			return notificationcontract.NotificationIntent{}, fmt.Errorf("approval code event is incomplete")
		}
	default:
		return notificationcontract.NotificationIntent{}, fmt.Errorf("code event type is unsupported")
	}
	sessionURL := *sessionURLBase
	sessionURL.RawQuery = url.Values{"workspaceId": []string{request.WorkspaceID}, "sessionId": []string{request.SessionID}}.Encode()
	variables := map[string]any{
		"session_name": request.SessionName,
		"session_url":  sessionURL.String(),
		"workspace_id": request.WorkspaceID,
		"run_id":       request.RunID,
	}
	if request.ErrorCode != "" {
		variables["error_code"] = request.ErrorCode
	}
	if request.ApprovalID != "" {
		variables["approval_id"] = request.ApprovalID
		variables["approval_kind"] = request.ApprovalKind
	}
	return notificationcontract.NotificationIntent{
		TenantID: tenantID, SourceEventID: request.SourceEventID, EventType: request.EventType, Severity: severity,
		RecipientUserIDs: []string{request.RecipientUserID}, SubjectType: "code_session", SubjectID: request.SessionID, SubjectVersion: request.RunID,
		GroupKey: request.WorkspaceID, DedupeKey: request.SourceEventID, OccurredAt: request.OccurredAt, Variables: variables,
	}, nil
}

func (adapter *Adapter) publish(writer http.ResponseWriter, request *http.Request) {
	identity, ok := identitysdk.RequestIdentityFromContext(request.Context())
	if !ok || !identity.Principal.Known || strings.TrimSpace(identity.Principal.TenantID) == "" {
		writeError(writer, http.StatusUnauthorized, "console.code_event_identity_required")
		return
	}
	request.Body = http.MaxBytesReader(writer, request.Body, 64<<10)
	decoder := json.NewDecoder(request.Body)
	decoder.DisallowUnknownFields()
	var input PublishRequest
	if err := decoder.Decode(&input); err != nil {
		writeError(writer, http.StatusBadRequest, "console.code_event_invalid")
		return
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		writeError(writer, http.StatusBadRequest, "console.code_event_invalid")
		return
	}
	tenantID := strings.TrimSpace(identity.Principal.TenantID)
	projection, err := input.projection(tenantID)
	if err != nil {
		writeError(writer, http.StatusBadRequest, "console.code_event_invalid")
		return
	}
	if err := adapter.bridge.ProjectSession(request.Context(), projection); err != nil {
		writeError(writer, http.StatusServiceUnavailable, "console.code_session_projection_unavailable")
		return
	}
	if strings.TrimSpace(input.EventType) == "code.run.created" {
		writer.Header().Set("Content-Type", "application/json")
		writer.Header().Set("Cache-Control", "no-store")
		writer.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(writer).Encode(map[string]any{"source_event_id": projection.SourceEventID, "session_indexed": true})
		return
	}
	intent, err := input.intent(tenantID, adapter.sessionURLBase)
	if err != nil {
		writeError(writer, http.StatusBadRequest, "console.code_event_invalid")
		return
	}
	event, created, err := adapter.bridge.Publish(request.Context(), intent)
	if err != nil {
		writeError(writer, http.StatusServiceUnavailable, "console.notification_unavailable")
		return
	}
	writer.Header().Set("Content-Type", "application/json")
	writer.Header().Set("Cache-Control", "no-store")
	if created {
		writer.WriteHeader(http.StatusCreated)
	}
	_ = json.NewEncoder(writer).Encode(map[string]any{"event_id": event.EventID, "created": created})
}

func writeError(writer http.ResponseWriter, status int, code string) {
	writer.Header().Set("Content-Type", "application/json")
	writer.Header().Set("Cache-Control", "no-store")
	writer.WriteHeader(status)
	_ = json.NewEncoder(writer).Encode(map[string]string{"code": code})
}

var _ modulehttp.Adapter = (*Adapter)(nil)
