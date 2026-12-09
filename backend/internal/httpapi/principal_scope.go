package httpapi

import (
	"reflect"
	"strings"

	identitysdk "github.com/domainry/domainry-identity-sdk"
)

type identityDataScope string

func permissionScopes(principal identitysdk.Principal, permission string) ([]identityDataScope, bool) {
	if principal.AccessBundle == nil {
		return nil, false
	}
	seen := map[identityDataScope]bool{}
	for _, policy := range principal.AccessBundle.DataPolicies {
		key := strings.TrimSpace(string(policy.Resource)) + "." + strings.TrimSpace(string(policy.Action))
		if key != permission {
			continue
		}
		if policy.Effect == identitysdk.EffectDeny {
			return nil, false
		}
		if policy.Effect != identitysdk.EffectAllow || !scopePredicateMatches(policy.DataScopes, policy.Predicate) {
			continue
		}
		for _, scope := range policy.DataScopes {
			switch scope {
			case identitysdk.DataScopeAll, identitysdk.DataScopeOwner, identitysdk.DataScopeOrg, identitysdk.DataScopeOrgChild, identitysdk.DataScopeTargetOrg:
				seen[identityDataScope(scope)] = true
			}
		}
	}
	values := []identityDataScope{"all", "owner", "org", "org_child", "target_org"}
	result := make([]identityDataScope, 0, len(seen))
	for _, value := range values {
		if seen[value] {
			result = append(result, value)
		}
	}
	return result, len(result) != 0
}

func scopePredicateMatches(scopes []identitysdk.DataScope, predicate identitysdk.Predicate) bool {
	predicates := make([]identitysdk.Predicate, 0, len(scopes))
	for _, scope := range scopes {
		var expected identitysdk.Predicate
		switch scope {
		case identitysdk.DataScopeAll:
			return reflect.DeepEqual(predicate, identitysdk.Predicate{})
		case identitysdk.DataScopeOwner:
			expected = identitysdk.Predicate{Fact: "owner_user_id", Operator: identitysdk.OperatorEqual, Value: "$subject.id"}
		case identitysdk.DataScopeOrg:
			expected = identitysdk.Predicate{Fact: "owner_org_id", Operator: identitysdk.OperatorEqual, Value: "$subject.org_id"}
		case identitysdk.DataScopeOrgChild:
			expected = identitysdk.Predicate{Fact: "owner_org_id", Operator: identitysdk.OperatorIn, Value: "$subject.org_scope_ids"}
		case identitysdk.DataScopeTargetOrg:
			expected = identitysdk.Predicate{Fact: "owner_org_id", Operator: identitysdk.OperatorIn, Value: "$subject.support_org_scope_ids"}
		default:
			return false
		}
		predicates = append(predicates, expected)
	}
	if len(predicates) == 1 {
		return reflect.DeepEqual(predicate, predicates[0])
	}
	return len(predicates) > 1 && reflect.DeepEqual(predicate, identitysdk.Predicate{Any: predicates})
}
