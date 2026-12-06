package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	identitysdk "github.com/domainry/domainry-identity-sdk"
	"github.com/domainry/domainry-runtime/pkg/runtimeengine"
)

type overviewMetric struct {
	Value       int    `json:"value"`
	SourceOwner string `json:"source_owner"`
	Status      string `json:"status"`
}

type overviewSource struct {
	Key         string `json:"key"`
	SourceOwner string `json:"source_owner"`
	Status      string `json:"status"`
}

func (application *handler) status(response http.ResponseWriter, _ *http.Request) {
	writeJSON(response, http.StatusOK, map[string]any{
		"project_key": "domainry_console", "project_name": "Domainry Console", "status": "ready",
	})
}

func (application *handler) overview(response http.ResponseWriter, request *http.Request) {
	principal, ok := identitysdk.PrincipalFromContext(request.Context())
	if !ok || !principal.Known {
		writeError(response, request, http.StatusUnauthorized, "auth.unauthenticated", nil)
		return
	}
	counts := map[string]overviewMetric{}
	for resource, definition := range resources {
		page, err := application.engine.List(request.Context(), definition.objectKey, runtimeengine.Query{Page: 1, PageSize: 1})
		if err != nil {
			writeEngineError(response, request, err)
			return
		}
		counts[resource] = overviewMetric{Value: page.Total, SourceOwner: "domainry-console", Status: "ready"}
	}
	activeDevices := 0
	for _, trust := range []string{"registered", "trusted"} {
		page, err := application.engine.List(request.Context(), "device_registration", runtimeengine.Query{Page: 1, PageSize: 1, Filters: map[string]any{"trust_level": trust}})
		if err != nil {
			writeEngineError(response, request, err)
			return
		}
		activeDevices += page.Total
	}
	counts["devices"] = overviewMetric{Value: activeDevices, SourceOwner: "domainry-console", Status: "ready"}

	requests := []struct {
		key   string
		owner string
		path  string
	}{
		{key: "organizations", owner: "domainry-identity", path: "/api/identity/organization-units"},
		{key: "members", owner: "domainry-identity", path: "/api/identity/users"},
		{key: "environments", owner: "domainry-code-control", path: "/api/code/v1/environments?tenantId=" + url.QueryEscape(principal.TenantID)},
		{key: "sessions", owner: "domainry-code-control", path: "/api/code/v1/session-index?tenantId=" + url.QueryEscape(principal.TenantID)},
		{key: "budgets", owner: "domainry-usage", path: "/api/sources/usage/budgets"},
	}
	var wait sync.WaitGroup
	var lock sync.Mutex
	for _, item := range requests {
		wait.Add(1)
		go func() {
			defer wait.Done()
			value, ready := overviewSourceCount(request, item.path)
			status := "unavailable"
			if ready {
				status = "ready"
			}
			lock.Lock()
			counts[item.key] = overviewMetric{Value: value, SourceOwner: item.owner, Status: status}
			lock.Unlock()
		}()
	}
	wait.Add(1)
	go func() {
		defer wait.Done()
		client, configured := application.sources["guard"]
		value, status := overviewGuardFindingCount(request, client, configured, principal.TenantID)
		lock.Lock()
		counts["risks"] = overviewMetric{Value: value, SourceOwner: "domainry-guard", Status: status}
		lock.Unlock()
	}()
	wait.Add(1)
	go func() {
		defer wait.Done()
		value, status := overviewMonitoringIssueCount(request)
		lock.Lock()
		counts["health_issues"] = overviewMetric{Value: value, SourceOwner: "domainry-monitoring", Status: status}
		lock.Unlock()
	}()
	wait.Wait()

	sources := []overviewSource{
		{Key: "organizations", SourceOwner: "domainry-identity", Status: counts["organizations"].Status},
		{Key: "members", SourceOwner: "domainry-identity", Status: counts["members"].Status},
		{Key: "environments", SourceOwner: "domainry-code-control", Status: counts["environments"].Status},
		{Key: "sessions", SourceOwner: "domainry-code-control", Status: counts["sessions"].Status},
		{Key: "models", SourceOwner: "domainry-model", Status: sourceStatus(application.sources, "model")},
		{Key: "usage", SourceOwner: "domainry-usage", Status: counts["budgets"].Status},
		{Key: "secrets", SourceOwner: "domainry-secret", Status: sourceStatus(application.sources, "secret")},
		{Key: "risks", SourceOwner: "domainry-guard", Status: counts["risks"].Status},
		{Key: "health_issues", SourceOwner: "domainry-monitoring", Status: counts["health_issues"].Status},
	}
	writeJSON(response, http.StatusOK, map[string]any{"counts": counts, "external_sources": sources})
}

func overviewMonitoringIssueCount(original *http.Request) (int, string) {
	endpoint := strings.TrimRight(strings.TrimSpace(os.Getenv("DOMAINRY_CONSOLE_INTERNAL_ENDPOINT")), "/")
	if endpoint == "" {
		endpoint = "http://127.0.0.1:31800"
	}
	request, err := http.NewRequestWithContext(original.Context(), http.MethodGet, endpoint+"/api/monitoring/v2/snapshot", nil)
	if err != nil {
		return 0, "unavailable"
	}
	for _, name := range []string{"Authorization", "Cookie", "X-Tenant-ID"} {
		if value := original.Header.Get(name); value != "" {
			request.Header.Set(name, value)
		}
	}
	request.Header.Set("Accept", "application/json")
	result, err := (&http.Client{Timeout: 5 * time.Second}).Do(request)
	if err != nil {
		return 0, "unavailable"
	}
	defer result.Body.Close()
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		return 0, "unavailable"
	}
	content, err := io.ReadAll(io.LimitReader(result.Body, 4<<20))
	if err != nil {
		return 0, "unavailable"
	}
	var payload struct {
		Owners []struct {
			Status string `json:"status"`
		} `json:"owners"`
		CollectionErrors []json.RawMessage `json:"collection_errors"`
	}
	if err := json.Unmarshal(content, &payload); err != nil || payload.Owners == nil || payload.CollectionErrors == nil {
		return 0, "unavailable"
	}
	issues := len(payload.CollectionErrors)
	for _, owner := range payload.Owners {
		if owner.Status != "healthy" {
			issues++
		}
	}
	return issues, "ready"
}

func overviewGuardFindingCount(original *http.Request, client sourceClient, configured bool, tenantID string) (int, string) {
	if !configured || client.endpoint == "" {
		return 0, "not_connected"
	}
	token, err := client.token()
	if err != nil {
		return 0, "unavailable"
	}
	query := url.Values{
		"tenant_id": []string{tenantID},
		"status":    []string{"pending"},
		"limit":     []string{"1"},
	}
	request, err := http.NewRequestWithContext(original.Context(), http.MethodGet, client.endpoint+"/v1/security-findings?"+query.Encode(), nil)
	if err != nil {
		return 0, "unavailable"
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Accept", "application/json")
	result, err := client.http.Do(request)
	if err != nil {
		return 0, "unavailable"
	}
	defer result.Body.Close()
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		return 0, "unavailable"
	}
	content, err := io.ReadAll(io.LimitReader(result.Body, 4<<20))
	if err != nil {
		return 0, "unavailable"
	}
	var payload struct {
		Total *int `json:"total"`
	}
	if err := json.Unmarshal(content, &payload); err != nil || payload.Total == nil || *payload.Total < 0 {
		return 0, "unavailable"
	}
	return *payload.Total, "ready"
}

func overviewSourceCount(original *http.Request, path string) (int, bool) {
	endpoint := strings.TrimRight(strings.TrimSpace(os.Getenv("DOMAINRY_CONSOLE_INTERNAL_ENDPOINT")), "/")
	if endpoint == "" {
		endpoint = "http://127.0.0.1:31800"
	}
	request, err := http.NewRequestWithContext(original.Context(), http.MethodGet, endpoint+path, nil)
	if err != nil {
		return 0, false
	}
	for _, name := range []string{"Authorization", "Cookie", "X-Tenant-ID", "X-Domainry-Device-ID"} {
		if value := original.Header.Get(name); value != "" {
			request.Header.Set(name, value)
		}
	}
	request.Header.Set("Accept", "application/json")
	result, err := (&http.Client{Timeout: 5 * time.Second}).Do(request)
	if err != nil {
		return 0, false
	}
	defer result.Body.Close()
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		return 0, false
	}
	content, err := io.ReadAll(io.LimitReader(result.Body, 4<<20))
	if err != nil {
		return 0, false
	}
	var value any
	if err := json.Unmarshal(content, &value); err != nil {
		return 0, false
	}
	count, err := countOverviewPayload(value)
	return count, err == nil
}

func countOverviewPayload(value any) (int, error) {
	switch typed := value.(type) {
	case []any:
		return len(typed), nil
	case map[string]any:
		if total, ok := typed["total"].(float64); ok && total >= 0 {
			return int(total), nil
		}
		if items, ok := typed["items"].([]any); ok {
			return len(items), nil
		}
	}
	return 0, fmt.Errorf("overview source returned an unsupported count payload")
}

func sourceStatus(sources map[string]sourceClient, key string) string {
	client, ok := sources[key]
	if !ok || client.endpoint == "" {
		return "not_connected"
	}
	return "configured"
}
