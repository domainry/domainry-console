package httpapi

import (
	"net/http"

	identityhttp "github.com/domainry/domainry-identity-sdk/httpmiddleware"
	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
	"github.com/domainry/praxis-console/backend/internal/modulecatalog"
)

type handler struct {
	engine     runtimeengine.Engine
	idempotent runtimeengine.IdempotentRecordEngine
	modules    modulecatalog.Catalog
}

func New(engine runtimeengine.Engine) http.Handler {
	modules, err := modulecatalog.LoadFromEnvironment()
	if err != nil {
		panic(err)
	}
	application := &handler{engine: engine, modules: modules}
	application.idempotent, _ = engine.(runtimeengine.IdempotentRecordEngine)
	router := http.NewServeMux()
	router.HandleFunc("GET /api/project/status", application.status)
	router.HandleFunc("GET /api/console/overview", application.overview)
	router.HandleFunc("GET /api/console/modules", application.moduleCatalog)
	router.HandleFunc("GET /api/console/{resource}", application.list)
	router.HandleFunc("POST /api/console/{resource}", application.create)
	router.HandleFunc("PATCH /api/console/{resource}/{recordID}", application.update)
	router.HandleFunc("DELETE /api/console/{resource}/{recordID}", application.remove)
	return identityhttp.RequireAuthenticated(router)
}
