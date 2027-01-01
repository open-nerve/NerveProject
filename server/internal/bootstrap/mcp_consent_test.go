package bootstrap

import (
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPWriteConsentActionsAreDistinct(t *testing.T) {
	t.Parallel()
	rights := consentActions("nerve.delegate")
	names := map[string]string{}
	for _, r := range rights {
		if !r.Write {
			continue
		}
		if prev := names[r.Label]; prev != "" {
			t.Errorf("same decision text for %s and %s", prev, r.Key)
		}
		names[r.Label] = r.Key
	}
	for _, scope := range []string{"nerve.read", "nerve.collaborate", "nerve.delegate"} {
		choices := consentActions(scope)
		roles := access.Eligibility{Workspace: shared.RoleAdmin, Project: shared.RoleAdmin}
		keys := eligibleKeys(choices, roles, false)
		tools := directoryFor(identity.ConsentWorkspace{Projects: []identity.ConsentProject{{Rights: keys}}})
		if scope == "nerve.delegate" && len(tools) != 17 {
			t.Error("unexpected issue tool count", len(tools))
		}
		if (scope == "nerve.read") == slices.Contains(keys, "C.resume") {
			t.Error("wrong continuation for scope")
		}
		for _, r := range choices {
			if r.Elevated && scope != "nerve.delegate" || scope == "nerve.read" && r.Write {
				t.Error("privileged choice", scope, r.Key)
			}
		}
	}
}
