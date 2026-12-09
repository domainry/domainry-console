package composition

import (
	"net/http"
	"os"
	"strings"

	auditmodule "github.com/domainry/domainry-audit/module"
	connector "github.com/domainry/domainry-connector-sdk"
	connectorscatalog "github.com/domainry/domainry-connectors/catalog"
	connectorsmodule "github.com/domainry/domainry-connectors/module"
	webpush "github.com/domainry/domainry-connectors/providers/notification/web_push"
	deliverymodule "github.com/domainry/domainry-delivery/module"
	identitysdk "github.com/domainry/domainry-identity-sdk"
	identitybrowser "github.com/domainry/domainry-identity-sdk/browsergateway"
	identityhttpapi "github.com/domainry/domainry-identity-sdk/httpapi"
	identityremote "github.com/domainry/domainry-identity-sdk/remote"
	integrationmodule "github.com/domainry/domainry-integration/module"
	knowledgemodule "github.com/domainry/domainry-knowledge/module"
	lifecyclemodule "github.com/domainry/domainry-lifecycle/module"
	metadatamodule "github.com/domainry/domainry-metadata/module"
	monitoringmodule "github.com/domainry/domainry-monitoring/module"
	notificationmodule "github.com/domainry/domainry-notification/module"
	reportmodule "github.com/domainry/domainry-report/module"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
	schedulermodule "github.com/domainry/domainry-scheduler/module"
	"github.com/domainry/praxis-console/backend/internal/codeevents"
)

func installOwnerModules(options *runtimehost.Options, notifications *codeevents.Bridge) {
	options.IdentityFactory = identityremote.NewFactory(identityremote.ConfigFromEnvironment())
	options.IdentityBrowserGatewayFactory = func(binding identitysdk.Binding) (identityhttpapi.Adapter, error) {
		return identitybrowser.NewAdapter(binding, identitybrowser.Config{
			AllowGlobalApplication: true,
			ApplicationKey:         "praxis-console",
			Cookie: identitybrowser.CookieConfig{
				Name: "praxis_console_identity_refresh", Path: "/auth", Secure: consoleProduction(), SameSite: http.SameSiteLaxMode,
			},
			TenantSelectionCookie: identitybrowser.CookieConfig{
				Name: "praxis_console_identity_tenant_selection", Path: "/auth", Secure: consoleProduction(), SameSite: http.SameSiteLaxMode,
			},
		})
	}
	options.AuditFactory = auditmodule.NewFactory(auditmodule.Options{})
	options.MetadataFactory = metadatamodule.NewFactory()
	options.LifecycleFactory = lifecyclemodule.NewFactory(lifecyclemodule.OptionsFromEnvironment())
	integrationOptions := integrationmodule.OptionsFromEnvironment()
	integrationOptions.ConnectorCatalog = connectorscatalog.Definitions
	options.IntegrationFactory = integrationmodule.NewFactory(integrationOptions)
	options.KnowledgeFactory = knowledgemodule.NewFactory()
	options.KnowledgeOptionsFactory = knowledgeOptions
	options.Connectors = func(transport connector.Transport) (connector.ProviderSet, error) {
		providers, err := connectorsmodule.WorkAccountProviders(transport)
		if err != nil {
			return connector.ProviderSet{}, err
		}
		provider, err := webpush.New(transport)
		if err != nil {
			return connector.ProviderSet{}, err
		}
		providers.Providers = append(providers.Providers, provider)
		return providers, nil
	}
	options.MonitoringFactory = monitoringmodule.NewFactory(monitoringmodule.OptionsFromEnvironment())
	options.NotificationFactory = newNotificationFactoryBridge(notificationmodule.NewFactory(notificationmodule.OptionsFromEnvironment()), notifications)
	options.ReportFactory = reportmodule.NewFactory()
	options.SchedulerFactory = schedulermodule.NewFactory(schedulermodule.OptionsFromEnvironment())
	options.DeliveryFactory = deliverymodule.NewFactory()
}

func consoleProduction() bool {
	environment := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	return environment == "production" || environment == "prod"
}
