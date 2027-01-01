package bootstrap

import (
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPAdminMatrix(t *testing.T) {
	t.Parallel()
	actions := consentActions("nerve.delegate")
	admin, member, guest := shared.RoleAdmin, shared.RoleMember, shared.RoleGuest
	project := func(w, p shared.Role, public, archived bool) identity.ConsentProject {
		return identity.ConsentProject{ID: uuid.NewV7(), Epoch: 1, Identifier: "WEB", OwnOnly: p == guest,
			Rights: eligibleKeys(actions, access.Eligibility{Workspace: w, Project: p, Public: public}, archived)}
	}
	visible := func(w identity.ConsentWorkspace) mcp.Choices {
		out := mcp.Choices{}
		for _, tool := range directoryFor(w) {
			for _, b := range tool.Branches {
				out[b.Right] = true
			}
		}
		return out
	}
	p := project(admin, admin, false, false)
	w := identity.ConsentWorkspace{ID: uuid.NewV7(), Epoch: 1, Complete: true, Projects: []identity.ConsentProject{p}, Rights: workspaceCapabilities(actions, admin)}
	if got := len(directoryFor(w)); got != 43 {
		t.Errorf("full directory %d", got)
	}
	for _, key := range []string{"A.delete", "H.test", "H.rotate", "M.invite", "M.add", "J.create", "J.update", "J.default"} {
		if !visible(w)[key] {
			t.Errorf("missing %s", key)
		}
	}
	w.Projects = append(w.Projects, project(admin, guest, false, false))
	if visible(w)["A.delete"] || visible(w)["J.delete"] {
		t.Error("incomplete cascade scope")
	}
	w.Projects = w.Projects[:1]
	w.Rights = slices.DeleteFunc(slices.Clone(w.Rights), func(k string) bool { return strings.HasPrefix(k, "H.") && !strings.HasPrefix(k, "H.list") })
	if !visible(w)["H.list"] || visible(w)["H.test"] || visible(w)["H.create"] {
		t.Error("read-only H granted a write")
	}
	w.Complete = false
	for _, key := range []string{"A.update", "H.list", "M.invite", "M.add", "J.create", "J.directory", "M.directory"} {
		if visible(w)[key] {
			t.Errorf("partial scope %s", key)
		}
	}
	w.ID = uuid.NewV7()
	w.Rights = workspaceCapabilities(actions, member)
	w.Projects = []identity.ConsentProject{project(member, admin, false, false)}
	w.Complete = true
	if !visible(w)["J.update"] || visible(w)["A.update"] || visible(w)["H.list"] || visible(w)["M.invite"] {
		t.Error("project admin became workspace admin")
	}
	w.Projects = []identity.ConsentProject{project(member, guest, false, false)}
	if visible(w)["J.delete"] || visible(w)["J.create_workflow"] || visible(w)["M.add"] {
		t.Error("guest escalation")
	}
	w.Projects = []identity.ConsentProject{project(member, 0, true, false)}
	if !visible(w)["J.join"] || visible(w)["J.leave"] || visible(w)["J.update"] {
		t.Error("non-member")
	}
	w.Projects = []identity.ConsentProject{project(admin, admin, false, true)}
	if !visible(w)["J.unarchive"] || visible(w)["J.archive"] || visible(w)["J.create_workflow"] {
		t.Error("archived ceiling")
	}
}
