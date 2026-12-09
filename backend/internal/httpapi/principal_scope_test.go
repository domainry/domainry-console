package httpapi

import (
	"reflect"
	"testing"

	identitysdk "github.com/domainry/domainry-identity-sdk"
)

func TestPermissionScopesAcceptIdentityCanonicalPredicates(t *testing.T) {
	tests := []struct {
		name      string
		scopes    []identitysdk.DataScope
		predicate identitysdk.Predicate
		want      []identityDataScope
	}{
		{name: "all", scopes: []identitysdk.DataScope{identitysdk.DataScopeAll}, predicate: identitysdk.Predicate{}, want: []identityDataScope{"all"}},
		{name: "owner", scopes: []identitysdk.DataScope{identitysdk.DataScopeOwner}, predicate: identitysdk.Predicate{Fact: "owner_user_id", Operator: identitysdk.OperatorEqual, Value: "$subject.id"}, want: []identityDataScope{"owner"}},
		{name: "organization", scopes: []identitysdk.DataScope{identitysdk.DataScopeOrg}, predicate: identitysdk.Predicate{Fact: "owner_org_id", Operator: identitysdk.OperatorEqual, Value: "$subject.org_id"}, want: []identityDataScope{"org"}},
		{name: "organization children", scopes: []identitysdk.DataScope{identitysdk.DataScopeOrgChild}, predicate: identitysdk.Predicate{Fact: "owner_org_id", Operator: identitysdk.OperatorIn, Value: "$subject.org_scope_ids"}, want: []identityDataScope{"org_child"}},
		{name: "target organization", scopes: []identitysdk.DataScope{identitysdk.DataScopeTargetOrg}, predicate: identitysdk.Predicate{Fact: "owner_org_id", Operator: identitysdk.OperatorIn, Value: "$subject.support_org_scope_ids"}, want: []identityDataScope{"target_org"}},
		{
			name:   "combined",
			scopes: []identitysdk.DataScope{identitysdk.DataScopeOwner, identitysdk.DataScopeOrg},
			predicate: identitysdk.Predicate{Any: []identitysdk.Predicate{
				{Fact: "owner_user_id", Operator: identitysdk.OperatorEqual, Value: "$subject.id"},
				{Fact: "owner_org_id", Operator: identitysdk.OperatorEqual, Value: "$subject.org_id"},
			}},
			want: []identityDataScope{"owner", "org"},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			principal := scopeTestPrincipal(test.scopes, test.predicate)
			got, ok := permissionScopes(principal, "code.git_provider_connections.create")
			if !ok || !reflect.DeepEqual(got, test.want) {
				t.Fatalf("permissionScopes() = %#v, %v; want %#v, true", got, ok, test.want)
			}
		})
	}
}

func TestPermissionScopesRejectNonCanonicalPredicates(t *testing.T) {
	tests := []struct {
		name      string
		scopes    []identitysdk.DataScope
		predicate identitysdk.Predicate
	}{
		{name: "missing organization predicate", scopes: []identitysdk.DataScope{identitysdk.DataScopeOrg}, predicate: identitysdk.Predicate{}},
		{name: "custom organization fact", scopes: []identitysdk.DataScope{identitysdk.DataScopeOrg}, predicate: identitysdk.Predicate{Fact: "department_id", Operator: identitysdk.OperatorEqual, Value: "$subject.org_id"}},
		{name: "wrong subject claim", scopes: []identitysdk.DataScope{identitysdk.DataScopeOwner}, predicate: identitysdk.Predicate{Fact: "owner_user_id", Operator: identitysdk.OperatorEqual, Value: "$subject.org_id"}},
		{name: "extra restriction", scopes: []identitysdk.DataScope{identitysdk.DataScopeOrg}, predicate: identitysdk.Predicate{All: []identitysdk.Predicate{{Fact: "owner_org_id", Operator: identitysdk.OperatorEqual, Value: "$subject.org_id"}, {Fact: "status", Operator: identitysdk.OperatorEqual, Value: "active"}}}},
		{name: "unsupported scope", scopes: []identitysdk.DataScope{"project"}, predicate: identitysdk.Predicate{}},
		{name: "no scopes", scopes: nil, predicate: identitysdk.Predicate{}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			principal := scopeTestPrincipal(test.scopes, test.predicate)
			if got, ok := permissionScopes(principal, "code.git_provider_connections.create"); ok || len(got) != 0 {
				t.Fatalf("permissionScopes() = %#v, %v; want no scopes, false", got, ok)
			}
		})
	}
}

func scopeTestPrincipal(scopes []identitysdk.DataScope, predicate identitysdk.Predicate) identitysdk.Principal {
	return identitysdk.Principal{AccessBundle: &identitysdk.AccessBundle{DataPolicies: []identitysdk.DataPolicy{{
		Resource:   identitysdk.ResourceType("code.git_provider_connections"),
		Action:     identitysdk.Action("create"),
		Effect:     identitysdk.EffectAllow,
		DataScopes: scopes,
		Predicate:  predicate,
	}}}}
}
