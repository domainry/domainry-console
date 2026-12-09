package codeevents

import (
	"testing"

	actioncontract "github.com/domainry/domainry-foundation/action"
)

func TestActionRequiresExactConsoleApplicationServiceGrant(t *testing.T) {
	definition := Action()
	if definition.Authorization.Strategy != actioncontract.AuthorizationSigned ||
		definition.Authorization.PolicyKey != ActionKey ||
		len(definition.Authorization.Audiences) != 1 ||
		definition.Authorization.Audiences[0] != "praxis-console" {
		t.Fatalf("authorization=%+v", definition.Authorization)
	}
	if definition.Permission != nil {
		t.Fatalf("application service action must not publish an end-user permission: %+v", definition.Permission)
	}
}
