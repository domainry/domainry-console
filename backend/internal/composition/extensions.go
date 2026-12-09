package composition

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	integrationsdk "github.com/domainry/domainry-integration-sdk"
	notificationcontract "github.com/domainry/domainry-notification-sdk/contract"
	"github.com/domainry/domainry-runtime/pkg/runtimeext"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
)

func Extensions(runtimehost.ConnectorGateway) (runtimeext.ProjectExtensions, error) {
	templates, eventTypes, rules := codeNotificationDefinitions()
	return runtimeext.ProjectExtensions{
		TenantBootstrapParticipant: newConsoleTenantBootstrap(),
		Definitions: runtimeext.ProjectDefinitions{
			NotificationTemplates:  templates,
			NotificationEventTypes: eventTypes,
			NotificationRules:      rules,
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
