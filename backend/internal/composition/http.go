package composition

import (
	"net/http"

	"github.com/domainry/domainry-console/backend/internal/codeevents"
	"github.com/domainry/domainry-console/backend/internal/httpapi"
	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
)

func HTTP(sessions *codeevents.Bridge, bindings *httpapi.ServiceConversationBindings) runtimeengine.HTTPFactory {
	return func(engine runtimeengine.Engine) http.Handler {
		if err := bindings.Bind(engine); err != nil {
			panic(err)
		}
		return httpapi.New(engine, sessions)
	}
}
