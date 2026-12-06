package httpapi

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
)

func writeEngineError(response http.ResponseWriter, request *http.Request, err error) {
	parameters := map[string]string(nil)
	if typed, ok := runtimeengine.AsError(err); ok {
		parameters = typed.Parameters
	}
	writeError(response, request, runtimeengine.HTTPStatus(err), runtimeengine.ErrorCode(err), parameters)
}

func writeError(response http.ResponseWriter, request *http.Request, status int, code string, parameters map[string]string) {
	message := "请求无法完成"
	switch status {
	case http.StatusBadRequest:
		message = "请求内容无效"
	case http.StatusUnauthorized:
		message = "请先登录"
	case http.StatusForbidden:
		message = "当前账号没有执行此操作的权限"
	case http.StatusNotFound:
		message = "请求的资源不存在"
	case http.StatusConflict:
		message = "资源已被其他操作更新，请刷新后重试"
	case http.StatusTooManyRequests:
		message = "操作过于频繁，请稍后重试"
	case http.StatusServiceUnavailable:
		message = "依赖服务暂时不可用"
	}
	writeJSONStatus(response, status, map[string]any{
		"code": code, "message": message, "params": parameters,
		"request_id": strings.TrimSpace(request.Header.Get("X-Request-ID")),
	})
}

func writeJSON(response http.ResponseWriter, status int, value any) {
	writeJSONStatus(response, status, value)
}

func writeJSONStatus(response http.ResponseWriter, status int, value any) {
	response.Header().Set("Content-Type", "application/json; charset=utf-8")
	response.Header().Set("Cache-Control", "no-store")
	response.Header().Set("X-Content-Type-Options", "nosniff")
	response.WriteHeader(status)
	_ = json.NewEncoder(response).Encode(value)
}
