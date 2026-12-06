package composition

import (
	connector "github.com/domainry/domainry-connector-sdk"
	"github.com/domainry/domainry-console/backend/internal/codeevents"
	"github.com/domainry/domainry-console/backend/internal/httpapi"
	"github.com/domainry/domainry-foundation/modulehttp"
	"github.com/domainry/domainry-runtime/pkg/runtimeext"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
)

func Options(version string) runtimehost.Options {
	notifications := &codeevents.Bridge{}
	bindings := &httpapi.ServiceConversationBindings{}
	options := runtimehost.Options{
		Identity: runtimehost.BuildIdentity{
			RuntimeVersion:            version,
			RuntimeextContractVersion: runtimeext.ContractVersion,
			ConnectorContractVersion:  connector.ContractVersion,
		},
		ModelFile:         "backend/model.json",
		ProjectExtensions: Extensions,
		ProjectHTTP:       HTTP(notifications, bindings),
		ProjectHTTPAdapters: func() []modulehttp.Adapter {
			codeEvents, err := codeevents.NewAdapter(notifications)
			if err != nil {
				panic(err)
			}
			serviceConversations, err := httpapi.NewServiceConversationAdapter(bindings)
			if err != nil {
				panic(err)
			}
			return []modulehttp.Adapter{codeEvents, serviceConversations}
		},
	}
	installOwnerModules(&options, notifications)
	return options
}
