package composition

import (
	"net/http"

	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
	"github.com/domainry/praxis-console/backend/internal/httpapi"
)

func HTTP() runtimeengine.HTTPFactory {
	return func(engine runtimeengine.Engine) http.Handler {
		return httpapi.New(engine)
	}
}
