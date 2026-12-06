package httpapi

import (
	"net/http"

	"github.com/domainry/domainry-console/backend/internal/codeevents"
	identityhttp "github.com/domainry/domainry-identity-sdk/httpmiddleware"
	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
)

type handler struct {
	engine     runtimeengine.Engine
	idempotent runtimeengine.IdempotentRecordEngine
	sources    map[string]sourceClient
	code       codeControlClient
}

func New(engine runtimeengine.Engine, sessions *codeevents.Bridge) http.Handler {
	application := &handler{engine: engine, sources: sourceClientsFromEnvironment(), code: codeControlClientFromEnvironment()}
	if err := sessions.BindSessionProjector(application); err != nil {
		panic(err)
	}
	application.idempotent, _ = engine.(runtimeengine.IdempotentRecordEngine)
	router := http.NewServeMux()
	router.HandleFunc("GET /api/project/status", application.status)
	router.HandleFunc("GET /api/console/overview", application.overview)
	router.HandleFunc("GET /api/console/{resource}", application.list)
	router.HandleFunc("POST /api/console/{resource}", application.create)
	router.HandleFunc("PATCH /api/console/{resource}/{recordID}", application.update)
	router.HandleFunc("DELETE /api/console/{resource}/{recordID}", application.remove)
	router.HandleFunc("/api/sources/{path...}", application.source)
	router.HandleFunc("/api/guard/{path...}", application.guardControl)
	router.HandleFunc("/api/code/{path...}", application.codeControl)
	return identityhttp.RequireAuthenticated(router)
}
