package modulecatalog

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	Schema          = "praxis-console-module-catalog-v1"
	ShellContract   = "praxis-console-shell-v1"
	ConsoleVersion  = "1.0.0"
	maximumModules  = 64
	maximumRoutes   = 32
	maximumBindings = 16
)

var (
	keyPattern          = regexp.MustCompile(`^[a-z][a-z0-9-]{1,63}$`)
	versionPattern      = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+$`)
	revisionPattern     = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$`)
	capabilityPattern   = regexp.MustCompile(`^[a-z][a-z0-9_.:-]{0,127}$`)
	exportPattern       = regexp.MustCompile(`^[A-Za-z_$][A-Za-z0-9_$]{0,127}$`)
	navigationGroups    = map[string]struct{}{"identity": {}, "resources": {}, "development": {}, "security": {}, "overview": {}}
	navigationIcons     = map[string]struct{}{"key-round": {}, "cpu": {}, "receipt-text": {}, "shield-check": {}, "activity": {}, "server": {}, "network": {}, "users": {}, "bot": {}}
	reservedShellRoutes = map[string]struct{}{"/overview": {}}
)

type Catalog struct {
	Schema        string   `json:"schema"`
	Revision      string   `json:"revision"`
	ShellContract string   `json:"shell_contract"`
	Modules       []Module `json:"modules"`
}

type Module struct {
	ModuleKey             string       `json:"module_key"`
	OwnerService          string       `json:"owner_service"`
	Version               string       `json:"version"`
	ShellContractVersion  string       `json:"shell_contract_version"`
	FrontendEntry         string       `json:"frontend_entry"`
	ContentDigestSHA256   string       `json:"content_digest_sha256"`
	Integrity             string       `json:"integrity"`
	Routes                []Route      `json:"routes"`
	Navigation            []Navigation `json:"navigation"`
	APIBindings           []APIBinding `json:"api_bindings"`
	Locales               []string     `json:"locales"`
	MinimumConsoleVersion string       `json:"minimum_console_version"`
}

type Route struct {
	Path                 string   `json:"path"`
	Export               string   `json:"export"`
	RequiredCapabilities []string `json:"required_capabilities"`
}

type Navigation struct {
	Group                string            `json:"group"`
	Key                  string            `json:"key"`
	Route                string            `json:"route"`
	Icon                 string            `json:"icon"`
	Labels               map[string]string `json:"labels"`
	RequiredCapabilities []string          `json:"required_capabilities"`
}

type APIBinding struct {
	Audience           string   `json:"audience"`
	PathPrefixes       []string `json:"path_prefixes"`
	Methods            []string `json:"methods"`
	BrowserSessionPath string   `json:"browser_session_path"`
}

func Empty() Catalog {
	return Catalog{Schema: Schema, Revision: "modules-disabled", ShellContract: ShellContract, Modules: []Module{}}
}

func (catalog Catalog) Validate() error {
	if catalog.Schema != Schema || catalog.ShellContract != ShellContract || !revisionPattern.MatchString(catalog.Revision) || len(catalog.Modules) > maximumModules {
		return errors.New("module catalog header is invalid")
	}
	moduleKeys := make(map[string]struct{}, len(catalog.Modules))
	routePaths := make(map[string]struct{})
	navigationKeys := make(map[string]struct{})
	for index, module := range catalog.Modules {
		if err := module.validate(); err != nil {
			return fmt.Errorf("module %d is invalid: %w", index, err)
		}
		if _, exists := moduleKeys[module.ModuleKey]; exists {
			return errors.New("module catalog contains duplicate module key")
		}
		moduleKeys[module.ModuleKey] = struct{}{}
		for _, route := range module.Routes {
			if _, exists := routePaths[route.Path]; exists {
				return errors.New("module catalog contains duplicate route")
			}
			routePaths[route.Path] = struct{}{}
		}
		for _, navigation := range module.Navigation {
			if _, exists := navigationKeys[navigation.Key]; exists {
				return errors.New("module catalog contains duplicate navigation key")
			}
			navigationKeys[navigation.Key] = struct{}{}
		}
	}
	return nil
}

func (module Module) validate() error {
	if !keyPattern.MatchString(module.ModuleKey) || !keyPattern.MatchString(module.OwnerService) || !versionPattern.MatchString(module.Version) ||
		module.ShellContractVersion != ShellContract || !versionPattern.MatchString(module.MinimumConsoleVersion) ||
		compareVersions(module.MinimumConsoleVersion, ConsoleVersion) > 0 || len(module.Routes) == 0 || len(module.Routes) > maximumRoutes ||
		len(module.Navigation) == 0 || len(module.Navigation) > maximumRoutes || len(module.APIBindings) == 0 || len(module.APIBindings) > maximumBindings ||
		!validEntry(module.FrontendEntry, module.ModuleKey, module.Version) || !validDigest(module.ContentDigestSHA256, module.Integrity) {
		return errors.New("module identity or artifact pin is invalid")
	}
	routes := make(map[string]Route, len(module.Routes))
	for _, route := range module.Routes {
		if !validRoutePath(route.Path) || !exportPattern.MatchString(route.Export) || !validCapabilities(route.RequiredCapabilities) {
			return errors.New("module route is invalid")
		}
		if _, reserved := reservedShellRoutes[route.Path]; reserved {
			return errors.New("module route conflicts with a reserved shell route")
		}
		if _, exists := routes[route.Path]; exists {
			return errors.New("module contains duplicate route")
		}
		routes[route.Path] = route
	}
	for _, navigation := range module.Navigation {
		if _, exists := navigationGroups[navigation.Group]; !exists {
			return errors.New("module navigation group is invalid")
		}
		if _, exists := navigationIcons[navigation.Icon]; !exists {
			return errors.New("module navigation icon is invalid")
		}
		if !keyPattern.MatchString(navigation.Key) ||
			!validCapabilities(navigation.RequiredCapabilities) || !validLabels(navigation.Labels) {
			return errors.New("module navigation is invalid")
		}
		route, exists := routes[navigation.Route]
		if !exists {
			return errors.New("module navigation references an unknown route")
		}
		if !slices.Equal(navigation.RequiredCapabilities, route.RequiredCapabilities) {
			return errors.New("module navigation capability does not match its route")
		}
	}
	audiences := make(map[string]struct{}, len(module.APIBindings))
	for _, binding := range module.APIBindings {
		if !keyPattern.MatchString(binding.Audience) || len(binding.PathPrefixes) == 0 || len(binding.PathPrefixes) > maximumBindings ||
			!validMethods(binding.Methods) || !validBrowserSessionPath(binding.BrowserSessionPath) {
			return errors.New("module API binding is invalid")
		}
		if _, exists := audiences[binding.Audience]; exists {
			return errors.New("module contains duplicate API audience")
		}
		audiences[binding.Audience] = struct{}{}
		for _, prefix := range binding.PathPrefixes {
			if !validPathPrefix(prefix) || strings.HasPrefix(binding.BrowserSessionPath+"/", prefix) ||
				strings.HasPrefix(prefix, binding.BrowserSessionPath+"/") {
				return errors.New("module API path prefix is invalid")
			}
		}
	}
	if !exactLocales(module.Locales) {
		return errors.New("module locales are invalid")
	}
	return nil
}

func validEntry(value, moduleKey, version string) bool {
	if !validRoutePath(value) || !strings.HasSuffix(value, ".js") {
		return false
	}
	return strings.HasPrefix(value, "/praxis/modules/"+moduleKey+"/"+version+"/")
}

func validRoutePath(value string) bool {
	return len(value) >= 2 && len(value) <= 512 && strings.HasPrefix(value, "/") && !strings.HasPrefix(value, "//") &&
		!strings.Contains(value, "..") && !strings.ContainsAny(value, "?#\\\x00\r\n")
}

func validPathPrefix(value string) bool {
	return validRoutePath(value) && strings.HasSuffix(value, "/")
}

func validBrowserSessionPath(value string) bool {
	return validRoutePath(value) && strings.HasPrefix(value, "/api/") && !strings.HasSuffix(value, "/") &&
		!strings.Contains(value, "%")
}

func validMethods(values []string) bool {
	if len(values) == 0 || len(values) > 8 {
		return false
	}
	allowed := map[string]struct{}{"GET": {}, "POST": {}, "PUT": {}, "PATCH": {}, "DELETE": {}}
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		if _, exists := allowed[value]; !exists {
			return false
		}
		if _, exists := seen[value]; exists {
			return false
		}
		seen[value] = struct{}{}
	}
	return true
}

func validDigest(digestHex, integrity string) bool {
	digest, err := hex.DecodeString(digestHex)
	if err != nil || len(digest) != sha256.Size || integrity != "sha256-"+base64.StdEncoding.EncodeToString(digest) {
		return false
	}
	return strings.ToLower(digestHex) == digestHex
}

func validCapabilities(values []string) bool {
	if len(values) == 0 || len(values) > 64 {
		return false
	}
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		if !capabilityPattern.MatchString(value) {
			return false
		}
		if _, exists := seen[value]; exists {
			return false
		}
		seen[value] = struct{}{}
	}
	return true
}

func validLabels(values map[string]string) bool {
	if len(values) != 3 {
		return false
	}
	for _, locale := range []string{"en-US", "zh-CN", "ja-JP"} {
		value, exists := values[locale]
		if !exists || strings.TrimSpace(value) != value || len([]rune(value)) < 1 || len([]rune(value)) > 80 || strings.ContainsAny(value, "<>&\x00\r\n") {
			return false
		}
	}
	return true
}

func exactLocales(values []string) bool {
	if len(values) != 3 {
		return false
	}
	expected := map[string]struct{}{"en-US": {}, "zh-CN": {}, "ja-JP": {}}
	for _, value := range values {
		if _, exists := expected[value]; !exists {
			return false
		}
		delete(expected, value)
	}
	return len(expected) == 0
}

func compareVersions(left, right string) int {
	leftParts := strings.Split(left, ".")
	rightParts := strings.Split(right, ".")
	for index := range 3 {
		leftValue, _ := strconv.ParseUint(leftParts[index], 10, 64)
		rightValue, _ := strconv.ParseUint(rightParts[index], 10, 64)
		if leftValue < rightValue {
			return -1
		}
		if leftValue > rightValue {
			return 1
		}
	}
	return 0
}
