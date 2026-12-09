package main

import (
	"os"
	"strings"

	"github.com/domainry/domainry-runtime/pkg/runtimehost"
	"github.com/domainry/praxis-console/backend/internal/composition"
)

var version = "development"

func main() {
	installDefaults()
	os.Exit(runtimehost.RunCommand(os.Args[1:], os.Stdout, os.Stderr, composition.Options(version)))
}

func installDefaults() {
	defaults := map[string]string{
		"PORT":           "31800",
		"HTTP_BIND_HOST": "127.0.0.1",
		"APP_DB_PATH":    "data/console.db",
		"APP_LOCALE":     "zh-CN",
	}
	if environment := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV"))); environment != "production" && environment != "prod" {
		defaults["AUDIT_EXPORT_TOKEN_KEY"] = "praxis-console-local-audit-export-key-2026"
		defaults["IDENTITY_ENDPOINT"] = "http://127.0.0.1:8081"
		defaults["IDENTITY_ISSUER"] = "http://localhost:8081"
		defaults["IDENTITY_AUDIENCE"] = "praxis-console"
		defaults["IDENTITY_BROWSER_APPLICATION_CREDENTIAL"] = "praxis-console-local-browser-credential-2026"
		defaults["IDENTITY_BROWSER_RETURN_URLS"] = "http://127.0.0.1:31800/auth/callback,http://localhost:31800/auth/callback"
	}
	for name, value := range defaults {
		if strings.TrimSpace(os.Getenv(name)) == "" {
			_ = os.Setenv(name, value)
		}
	}
}
