package httpapi

import "net/http"

func (application *handler) moduleCatalog(response http.ResponseWriter, request *http.Request) {
	response.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
	response.Header().Set("Referrer-Policy", "no-referrer")
	if request.URL.RawQuery != "" || request.ContentLength > 0 {
		writeError(response, request, http.StatusBadRequest, "console.module_catalog_request_invalid", nil)
		return
	}
	writeJSON(response, http.StatusOK, application.modules)
}
