package composition

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/domainry/domainry-console/backend/internal/codeevents"
	"github.com/domainry/domainry-console/backend/internal/httpapi"
	actioncontract "github.com/domainry/domainry-foundation/action"
	integrationsdk "github.com/domainry/domainry-integration-sdk"
	notificationcontract "github.com/domainry/domainry-notification-sdk/contract"
	"github.com/domainry/domainry-runtime/pkg/runtimeext"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
)

func Extensions(runtimehost.ConnectorGateway) (runtimeext.ProjectExtensions, error) {
	actions := codeControlActions()
	actions = append(actions, guardActions()...)
	actions = append(actions, codeevents.Action())
	actions = append(actions, httpapi.ServiceConversationActions()...)
	templates, eventTypes, rules := codeNotificationDefinitions()
	return runtimeext.ProjectExtensions{
		TenantBootstrapParticipant: newConsoleTenantBootstrap(),
		Definitions: runtimeext.ProjectDefinitions{
			ExternalAuthorizationActions: actions,
			NotificationTemplates:        templates,
			NotificationEventTypes:       eventTypes,
			NotificationRules:            rules,
			IntegrationConnections: []integrationsdk.ConnectionRequirement{{
				Key: "domainry_web_push", ConnectorKey: "notification", ProviderKey: "web_push",
				Name: "Domainry Web Push", Status: "configured", Config: json.RawMessage(`{}`),
			}},
		},
	}, nil
}

var _ runtimehost.ProjectExtensionFactory = Extensions

const (
	engineerModuleEntryPathInput = "engineer_module_entry_path"
	engineerModuleVersionInput   = "engineer_module_version"
)

type consoleTenantBootstrap struct {
	descriptor runtimeext.TenantBootstrapDescriptor
}

func newConsoleTenantBootstrap() *consoleTenantBootstrap {
	descriptor := runtimeext.TenantBootstrapDescriptor{
		Key:                 "domainry_console_initial_release",
		InputType:           "domainry.console.TenantBootstrapInput",
		ParticipantRevision: "1",
		InputFields: []runtimeext.TenantBootstrapInputField{
			{
				Key:      engineerModuleEntryPathInput,
				Type:     runtimeext.TenantBootstrapInputString,
				Required: true,
				Default:  "http://127.0.0.1:4173/",
				Format:   "uri",
			},
			{
				Key:       engineerModuleVersionInput,
				Type:      runtimeext.TenantBootstrapInputString,
				Required:  true,
				Default:   "0.1.0",
				MinLength: integerPointer(1),
				MaxLength: integerPointer(64),
				Pattern:   `^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$`,
			},
		},
		Records: []runtimeext.TenantBootstrapRecordCapability{{
			Key:       "engineer_role_module_release",
			ObjectKey: "role_module_release",
			Fields: []string{
				"release_key", "module_key", "name", "description", "profession",
				"release_channel", "module_version", "required_permission_key", "entry_path",
				"status", "supports_desktop", "supports_web", "supports_mobile",
			},
		}},
	}
	descriptor.InputContractSHA256 = descriptor.ComputedInputContractSHA256()
	return &consoleTenantBootstrap{descriptor: descriptor}
}

func (bootstrap *consoleTenantBootstrap) Descriptor() runtimeext.TenantBootstrapDescriptor {
	return bootstrap.descriptor
}

func (*consoleTenantBootstrap) BuildTenantBootstrap(_ context.Context, _ runtimeext.TenantBootstrapContext, input map[string]any) ([]runtimeext.TenantBootstrapRecord, error) {
	entryPath, entryPathOK := input[engineerModuleEntryPathInput].(string)
	version, versionOK := input[engineerModuleVersionInput].(string)
	entryPath, version = strings.TrimSpace(entryPath), strings.TrimSpace(version)
	if !entryPathOK || !versionOK || entryPath == "" || version == "" {
		return nil, fmt.Errorf("engineer Role Module bootstrap input is invalid")
	}
	return []runtimeext.TenantBootstrapRecord{{
		CapabilityKey: "engineer_role_module_release",
		Data: map[string]any{
			"release_key":             "engineer@" + version,
			"module_key":              "engineer",
			"name":                    "工程师工作台",
			"description":             "Desktop、Web 与 PWA 共用的多端工程师编码环境。",
			"profession":              "engineer",
			"release_channel":         "stable",
			"module_version":          version,
			"required_permission_key": "code.sessions.get",
			"entry_path":              entryPath,
			"status":                  "active",
			"supports_desktop":        true,
			"supports_web":            true,
			"supports_mobile":         true,
		},
	}}, nil
}

func integerPointer(value int) *int { return &value }

func codeNotificationDefinitions() ([]notificationcontract.NotificationTemplate, []notificationcontract.NotificationEventType, []notificationcontract.NotificationRule) {
	events := []struct {
		key       string
		severity  string
		titleZH   string
		bodyZH    string
		titleEN   string
		bodyEN    string
		variables []notificationcontract.NotificationTemplateVariable
	}{
		{
			key: "code.run.completed", severity: "info", titleZH: "编码任务已完成", bodyZH: "{{session_name}} 的运行已经完成。",
			titleEN: "Coding run completed", bodyEN: "The run for {{session_name}} has completed.",
			variables: codeNotificationVariables(),
		},
		{
			key: "code.run.cancelled", severity: "info", titleZH: "编码任务已取消", bodyZH: "{{session_name}} 的运行已取消。",
			titleEN: "Coding run cancelled", bodyEN: "The run for {{session_name}} was cancelled.",
			variables: codeNotificationVariables(),
		},
		{
			key: "code.run.failed", severity: "critical", titleZH: "编码任务执行失败", bodyZH: "{{session_name}} 的运行失败，错误代码：{{error_code}}。",
			titleEN: "Coding run failed", bodyEN: "The run for {{session_name}} failed with code {{error_code}}.",
			variables: append(codeNotificationVariables(), notificationcontract.NotificationTemplateVariable{Key: "error_code", Type: "string", Required: true}),
		},
		{
			key: "code.approval.requested", severity: "warning", titleZH: "编码任务等待审批", bodyZH: "{{session_name}} 正在等待 {{approval_kind}} 审批。",
			titleEN: "Coding approval required", bodyEN: "{{session_name}} is waiting for {{approval_kind}} approval.",
			variables: append(codeNotificationVariables(),
				notificationcontract.NotificationTemplateVariable{Key: "approval_id", Type: "string", Required: true},
				notificationcontract.NotificationTemplateVariable{Key: "approval_kind", Type: "string", Required: true},
			),
		},
	}
	templates := make([]notificationcontract.NotificationTemplate, 0, len(events))
	eventTypes := make([]notificationcontract.NotificationEventType, 0, len(events))
	rules := make([]notificationcontract.NotificationRule, 0, len(events))
	for _, event := range events {
		templateKey := event.key + ".web_push"
		templateVariables := make([]notificationcontract.NotificationTemplateVariable, 0, len(event.variables))
		for _, variable := range event.variables {
			typeName := "text"
			if variable.Key == "session_url" {
				typeName = "url"
			}
			templateVariables = append(templateVariables, notificationcontract.NotificationTemplateVariable{Key: variable.Key, Type: typeName, Required: variable.Required})
		}
		templates = append(templates, notificationcontract.NotificationTemplate{
			Key: templateKey, Name: event.titleZH, Channel: "native_push", Provider: "web_push", Status: "published", Version: 1, DefaultLocale: "zh-CN",
			Variables: templateVariables,
			Locales: map[string]notificationcontract.NotificationTemplateContent{
				"zh-CN": {Title: event.titleZH, Text: event.bodyZH, Actions: []notificationcontract.NotificationTemplateAction{{Label: "打开会话", URL: "{{session_url}}", Style: "primary"}}},
				"en-US": {Title: event.titleEN, Text: event.bodyEN, Actions: []notificationcontract.NotificationTemplateAction{{Label: "Open session", URL: "{{session_url}}", Style: "primary"}}},
			},
		})
		eventTypes = append(eventTypes, notificationcontract.NotificationEventType{
			Key: event.key, Source: "code", Category: "coding", DefaultSeverity: event.severity, MandatoryInApp: true,
			TemplateKey: event.key + ".in_app", DefaultLocale: "zh-CN", Variables: event.variables, Version: 1, Status: "published",
			Locales: map[string]notificationcontract.NotificationInboxEventTypeContent{
				"zh-CN": {Title: event.titleZH, Body: event.bodyZH},
				"en-US": {Title: event.titleEN, Body: event.bodyEN},
			},
		})
		rules = append(rules, notificationcontract.NotificationRule{
			EventTypeKey: event.key, Enabled: true, MandatoryInApp: true, MinimumSeverity: event.severity, DedupeWindowSeconds: 300,
			Channels: []notificationcontract.NotificationRuleChannel{
				{Channel: "in_app", Mandatory: true},
				{Channel: "native_push", TemplateKey: templateKey, ConnectorKey: "notification", ConnectionKey: "domainry_web_push", Operation: "send", DeliveryMode: "immediate"},
			},
		})
	}
	return templates, eventTypes, rules
}

func codeNotificationVariables() []notificationcontract.NotificationTemplateVariable {
	return []notificationcontract.NotificationTemplateVariable{
		{Key: "session_name", Type: "string", Required: true},
		{Key: "session_url", Type: "string", Required: true},
		{Key: "workspace_id", Type: "string", Required: true},
		{Key: "run_id", Type: "string", Required: true},
	}
}

type codeControlActionSpec struct {
	permission string
	method     string
	route      string
	label      string
	write      bool
	risk       actioncontract.RiskLevel
}

func codeControlActions() []actioncontract.ActionDefinition {
	specs := []codeControlActionSpec{
		{"code.control_config.get", http.MethodGet, "/api/code/v1/config", "查看编码控制配置", false, actioncontract.RiskLow},
		{"code.nodes.list", http.MethodGet, "/api/code/v1/nodes", "查看编码节点", false, actioncontract.RiskLow},
		{"code.git_provider_connections.list", http.MethodGet, "/api/code/v1/git-provider-connections", "查看 Git Provider 连接列表", false, actioncontract.RiskLow},
		{"code.git_provider_connections.get", http.MethodGet, "/api/code/v1/git-provider-connections/{gitProviderConnectionID}", "查看 Git Provider 连接", false, actioncontract.RiskLow},
		{"code.git_provider_connections.create", http.MethodPost, "/api/code/v1/git-provider-connections", "创建 Git Provider 连接", true, actioncontract.RiskHigh},
		{"code.repository_bindings.list", http.MethodGet, "/api/code/v1/repository-bindings", "查看代码库绑定列表", false, actioncontract.RiskLow},
		{"code.repository_bindings.get", http.MethodGet, "/api/code/v1/repository-bindings/{repositoryBindingID}", "查看代码库绑定", false, actioncontract.RiskLow},
		{"code.repository_bindings.create", http.MethodPost, "/api/code/v1/repository-bindings", "创建代码库绑定", true, actioncontract.RiskMedium},
		{"code.environment_blueprints.list", http.MethodGet, "/api/code/v1/environment-blueprints", "查看环境模板列表", false, actioncontract.RiskLow},
		{"code.environment_blueprints.get", http.MethodGet, "/api/code/v1/environment-blueprints/{blueprintID}/versions/{version}", "查看环境模板", false, actioncontract.RiskLow},
		{"code.environment_blueprints.create", http.MethodPost, "/api/code/v1/environment-blueprints", "创建环境模板版本", true, actioncontract.RiskMedium},
		{"code.environments.list", http.MethodGet, "/api/code/v1/environments", "查看开发环境列表", false, actioncontract.RiskLow},
		{"code.environments.get", http.MethodGet, "/api/code/v1/environments/{environmentID}", "查看开发环境", false, actioncontract.RiskLow},
		{"code.environments.create", http.MethodPost, "/api/code/v1/environments", "创建开发环境", true, actioncontract.RiskHigh},
		{"code.sessions.list", http.MethodGet, "/api/code/v1/session-index", "查看编码会话列表", false, actioncontract.RiskLow},
		{"code.sessions.get", http.MethodGet, "/api/code/v1/session-index/{sessionID}", "查看编码会话", false, actioncontract.RiskLow},
		{"code.sessions.upsert", http.MethodPost, "/api/code/v1/session-index", "更新编码会话索引", true, actioncontract.RiskMedium},
		{"code.workspaces.manage", http.MethodPost, "/api/code/v1/workspaces/command", "管理编码工作区", true, actioncontract.RiskHigh},
		{"code.connections.get", http.MethodGet, "/api/code/v1/workspaces/{workspaceID}/connection", "取得工作区连接票据", false, actioncontract.RiskMedium},
		{"code.agent.prompt", http.MethodGet, "/api/code/v1/workspaces/{workspaceID}/conversation-context", "签发 Agent 消息上下文", false, actioncontract.RiskMedium},
		{"code.snapshots.list", http.MethodGet, "/api/code/v1/workspaces/{workspaceID}/snapshots", "查看工作区快照列表", false, actioncontract.RiskLow},
		{"code.snapshots.get", http.MethodGet, "/api/code/v1/workspaces/{workspaceID}/snapshots/{snapshotID}", "查看工作区快照", false, actioncontract.RiskLow},
		{"code.snapshots.create", http.MethodPost, "/api/code/v1/workspaces/{workspaceID}/snapshots", "创建工作区快照", true, actioncontract.RiskHigh},
		{"code.snapshots.delete", http.MethodDelete, "/api/code/v1/workspaces/{workspaceID}/snapshots/{snapshotID}", "删除工作区快照", true, actioncontract.RiskHigh},
		{"code.approvals.resolve", http.MethodPost, "/api/code/v1/workspaces/{workspaceID}/approvals/{approvalID}/resolve", "处理可信设备审批", true, actioncontract.RiskHigh},
	}
	actions := make([]actioncontract.ActionDefinition, 0, len(specs))
	for _, spec := range specs {
		operation := spec.permission[strings.LastIndexByte(spec.permission, '.')+1:]
		effect := actioncontract.EffectRead
		idempotency := "not_applicable"
		if spec.write {
			effect = actioncontract.EffectWrite
			idempotency = "caller_key_required"
		}
		actions = append(actions, actioncontract.ActionDefinition{
			Key: spec.permission, Owner: "module:domainry-code-control", SourceKind: "module_http",
			CapabilityKey: "code", CapabilityLabel: "编码环境", OperationKey: operation, OperationLabel: spec.label, Label: spec.label,
			Exposures:     []actioncontract.Exposure{actioncontract.ExposureManagement},
			Authorization: actioncontract.Authorization{Strategy: actioncontract.AuthorizationAuthenticated},
			HTTP:          &actioncontract.HTTPBinding{Method: spec.method, RouteTemplate: spec.route},
			Permission: &actioncontract.PermissionDefinition{
				Key: spec.permission, Owner: "module:domainry-code-control", ModuleKey: "code", GroupKey: "coding_control",
				ResourceKey: spec.permission[:strings.LastIndexByte(spec.permission, '.')], OperationKey: operation,
				Label: spec.label, Category: "编码环境", GrantMode: actioncontract.PermissionGrantDirect,
				ScopeKind: actioncontract.PermissionScopeNone, DefaultLocale: "zh-CN", LifecycleStatus: actioncontract.LifecycleActive,
			},
			EffectClass: effect, RiskLevel: spec.risk, IdempotencyDecision: idempotency,
			AuditClass: "code_control", AuditEvent: spec.permission, LifecycleStatus: actioncontract.LifecycleActive,
		})
	}
	return actions
}

func guardActions() []actioncontract.ActionDefinition {
	specs := []codeControlActionSpec{
		{"guard.policies.list", http.MethodGet, "/api/guard/policies", "查看消息准入策略", false, actioncontract.RiskLow},
		{"guard.policies.create", http.MethodPost, "/api/guard/policies", "创建消息准入策略版本", true, actioncontract.RiskMedium},
		{"guard.policies.activate", http.MethodPost, "/api/guard/policies/{releaseID}/activate", "灰度启用消息准入策略", true, actioncontract.RiskHigh},
		{"guard.policies.deactivate", http.MethodPost, "/api/guard/policies/{releaseID}/deactivate", "停用消息准入策略", true, actioncontract.RiskHigh},
		{"guard.detectors.list", http.MethodGet, "/api/guard/detectors", "查看检测器规则版本", false, actioncontract.RiskLow},
		{"guard.detectors.create", http.MethodPost, "/api/guard/detectors", "创建检测器规则版本", true, actioncontract.RiskMedium},
		{"guard.detectors.activate", http.MethodPost, "/api/guard/detectors/{releaseID}/activate", "灰度启用检测器规则", true, actioncontract.RiskHigh},
		{"guard.detectors.deactivate", http.MethodPost, "/api/guard/detectors/{releaseID}/deactivate", "停用检测器规则", true, actioncontract.RiskHigh},
		{"guard.findings.list", http.MethodGet, "/api/guard/findings", "查看安全事件队列", false, actioncontract.RiskLow},
		{"guard.findings.get", http.MethodGet, "/api/guard/findings/{findingID}", "查看安全事件证据", false, actioncontract.RiskLow},
		{"guard.findings.review", http.MethodPost, "/api/guard/findings/{findingID}/review", "复核安全事件", true, actioncontract.RiskHigh},
		{"guard.decisions.get", http.MethodGet, "/api/guard/decisions/{decisionID}", "查看消息准入判定", false, actioncontract.RiskLow},
		{"guard.feedback.create", http.MethodPost, "/api/guard/feedback", "提交安全判定反馈", true, actioncontract.RiskMedium},
	}
	actions := make([]actioncontract.ActionDefinition, 0, len(specs))
	for _, spec := range specs {
		operation := spec.permission[strings.LastIndexByte(spec.permission, '.')+1:]
		effect := actioncontract.EffectRead
		idempotency := "not_applicable"
		if spec.write {
			effect = actioncontract.EffectWrite
			idempotency = "caller_key_required"
		}
		actions = append(actions, actioncontract.ActionDefinition{
			Key: spec.permission, Owner: "module:domainry-guard", SourceKind: "module_http",
			CapabilityKey: "guard", CapabilityLabel: "会话安全", OperationKey: operation, OperationLabel: spec.label, Label: spec.label,
			Exposures:     []actioncontract.Exposure{actioncontract.ExposureManagement},
			Authorization: actioncontract.Authorization{Strategy: actioncontract.AuthorizationAuthenticated},
			HTTP:          &actioncontract.HTTPBinding{Method: spec.method, RouteTemplate: spec.route},
			Permission: &actioncontract.PermissionDefinition{
				Key: spec.permission, Owner: "module:domainry-guard", ModuleKey: "guard", GroupKey: "conversation_security",
				ResourceKey: spec.permission[:strings.LastIndexByte(spec.permission, '.')], OperationKey: operation,
				Label: spec.label, Category: "会话安全", GrantMode: actioncontract.PermissionGrantDirect,
				ScopeKind: actioncontract.PermissionScopeNone, DefaultLocale: "zh-CN", LifecycleStatus: actioncontract.LifecycleActive,
			},
			EffectClass: effect, RiskLevel: spec.risk, IdempotencyDecision: idempotency,
			AuditClass: "conversation_security", AuditEvent: spec.permission, LifecycleStatus: actioncontract.LifecycleActive,
		})
	}
	return actions
}
