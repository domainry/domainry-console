package composition

import (
	auditmodule "github.com/domainry/domainry-audit/module"
	connector "github.com/domainry/domainry-connector-sdk"
	connectorscatalog "github.com/domainry/domainry-connectors/catalog"
	connectorsmodule "github.com/domainry/domainry-connectors/module"
	webpush "github.com/domainry/domainry-connectors/providers/notification/web_push"
	"github.com/domainry/domainry-console/backend/internal/codeevents"
	deliverymodule "github.com/domainry/domainry-delivery/module"
	identitymodule "github.com/domainry/domainry-identity/module"
	integrationmodule "github.com/domainry/domainry-integration/module"
	knowledgemodule "github.com/domainry/domainry-knowledge/module"
	lifecyclemodule "github.com/domainry/domainry-lifecycle/module"
	metadatamodule "github.com/domainry/domainry-metadata/module"
	monitoringmodule "github.com/domainry/domainry-monitoring/module"
	notificationmodule "github.com/domainry/domainry-notification/module"
	reportmodule "github.com/domainry/domainry-report/module"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
	schedulermodule "github.com/domainry/domainry-scheduler/module"
)

func installOwnerModules(options *runtimehost.Options, notifications *codeevents.Bridge) {
	identityOptions := identitymodule.OptionsFromEnvironment()
	identityOptions.AuditFactory = auditmodule.NewFactory(auditmodule.Options{})
	identityOptions.MetadataFactory = metadatamodule.NewFactory()
	options.IdentityFactory = identitymodule.NewFactory(identityOptions)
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
