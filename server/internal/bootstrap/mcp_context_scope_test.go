package bootstrap

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func TestMCPContextUsesProjectGrantsForTargets(t *testing.T) {
	t.Parallel()
	live := (mcp.Contracts{}).Released()
	// J.create can also authorize issue fields for initial setup. This
	// does not confer any lookup on an existing project.
	w := identity.ConsentWorkspace{Complete: true, Rights: []string{
		"C.context", "C.context:need", "C.context:issue", "C.context:project",
		"C.time", "C.time:need", "C.time:project", "R.issue", "R.issue:issue",
	}}
	check := func(project, issue bool) {
		t.Helper()
		c := scopedDirectory(w, live)
		ctx, ok := personalBranch(c, "C.context")
		clock, timed := personalBranch(c, "C.time")
		if !ok || !timed || ctx.Input["need"].Kind == "" || clock.Input["need"].Kind == "" {
			t.Fatal("lost non-targeted workspace context")
		}
		if (ctx.Input["project"].Kind != "") != project || (clock.Input["project"].Kind != "") != project || (ctx.Input["issue"].Kind != "") != issue {
			t.Errorf("target fields did not match project grants, want project=%t issue=%t", project, issue)
		}
	}
	check(false, false)
	w.Projects = []identity.ConsentProject{
		{Rights: []string{"C.context", "C.context:issue", "C.time", "C.time:need", "R.issue"}},
		{Rights: []string{"C.context", "C.context:project", "C.time", "C.time:need", "C.time:project", "R.issue", "R.issue:issue"}},
	}
	check(true, false)
	w.Projects[0].Rights = append(w.Projects[0].Rights, "R.issue:issue")
	check(true, true)
}
