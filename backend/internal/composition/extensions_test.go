package composition

import (
	"os"
	"testing"

	"github.com/domainry/domainry-runtime/pkg/runtimeext"
	projectmodel "github.com/domainry/domainry-runtime/runtime/domain/project/model"
)

func TestProjectModelDecodes(t *testing.T) {
	raw, err := os.ReadFile("../../model.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := projectmodel.Decode(raw); err != nil {
		t.Fatal(err)
	}
}

func TestExtensionsRegisterWithRuntime(t *testing.T) {
	extensions, err := Extensions(nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := runtimeext.NewProjectExtensionRegistry().RegisterProjectExtensions(extensions); err != nil {
		t.Fatal(err)
	}
}
