package composition

import (
	connector "github.com/domainry/domainry-connector-sdk"
	"github.com/domainry/domainry-foundation/modulehttp"
	"github.com/domainry/domainry-runtime/pkg/runtimeext"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
	"github.com/domainry/praxis-console/backend/internal/codeevents"
)

func Options(version string) runtimehost.Options {
	notifications := &codeevents.Bridge{}
	options := runtimehost.Options{
		Identity: runtimehost.BuildIdentity{
			RuntimeVersion:            version,
			RuntimeextContractVersion: runtimeext.ContractVersion,
			ConnectorContractVersion:  connector.ContractVersion,
		},
		ModelFile:         "backend/model.json",
		ProjectExtensions: Extensions,
		ProjectHTTP:       HTTP(),
		ProjectHTTPAdapters: func() []modulehttp.Adapter {
			codeEvents, err := codeevents.NewAdapter(notifications)
			if err != nil {
				panic(err)
			}
			return []modulehttp.Adapter{codeEvents}
		},
	}
	installOwnerModules(&options, notifications)
	return options
}
