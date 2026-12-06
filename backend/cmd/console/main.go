package main

import (
	"os"
	"strings"

	"github.com/domainry/domainry-console/backend/internal/composition"
	"github.com/domainry/domainry-runtime/pkg/runtimehost"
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
	if environment := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV"))); environment != "production" {
		defaults["AUTH_DEFAULT_PASSWORD"] = "Domainry!123"
		defaults["AUTH_INITIAL_CREDENTIAL_ROTATION_REQUIRED"] = "false"
		defaults["AUTH_JWT_SECRET"] = "domainry-console-local-jwt-secret-2026"
		defaults["IDENTITY_DATA_SECRET_KEY"] = "domainry-console-local-identity-data-key-2026"
		defaults["AUDIT_EXPORT_TOKEN_KEY"] = "domainry-console-local-audit-export-key-2026"
		defaults["IDENTITY_BROWSER_RETURN_URLS"] = "http://127.0.0.1:31800/auth/callback,http://localhost:31800/auth/callback"
	}
	for name, value := range defaults {
		if strings.TrimSpace(os.Getenv(name)) == "" {
			_ = os.Setenv(name, value)
		}
	}
}
