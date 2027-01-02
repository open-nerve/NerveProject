package bootstrap

import (
	"context"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPAdminCreationOnly(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	u := e.world.ids["alice"]
	d := delegatedIssues{e, u, e.issuedToken(t, u, creationTarget(), "nerve.delegate", false)}
	q := memberQuery(t, d)
	tools := []string{}
	for _, tool := range q.Catalog {
		tools = append(tools, tool.Name)
	}
	if !slices.Equal(tools, []string{"continue_operation", "get_operation", "manage_workspace"}) || len(q.Projects) > 0 {
		t.Fatal("bootstrap", tools)
	}
	args := planArgs{"action": "create", "name": "Bootstrap", "slug": "bootstrap", "request_key": "onboard"}
	missing := d.tool(t, "manage_workspace", args, "needs_input")
	if missing["missing"] == nil || missing["organization_sizes"] == nil {
		t.Fatal("missing size choices")
	}
	args["organization_size"] = "2-10"
	op := d.approved(t, "manage_workspace", args)
	result := d.tool(t, "continue_operation", op, "ok")
	if result["reauthorize"] != true {
		t.Fatal("missing guidance")
	}
	if len(memberQuery(t, d).Catalog) != 1 {
		t.Fatal("creation right persisted")
	}
	d.tool(t, "get_operation", op, "ok")
	d.tool(t, "get_operation", planArgs{"request_key": "onboard", "tool": "manage_workspace"}, "ok")
	id := queryIDs(t, e.world.pool, "SELECT id FROM workspaces WHERE slug='bootstrap'")[0]
	for _, tool := range []string{"get_context", "manage_workspace"} {
		if n := mcpToolRequest(t, d.router, d.token, "2026-07-28", tool, planArgs{}).Code; n != 400 {
			t.Fatal("creation grant expanded")
		}
	}
	newConnection := delegatedIssues{e, u, e.issuedToken(t, u, id, "nerve.delegate", false)}
	newConnection.tool(t, "get_context", planArgs{}, "ok")
	newConnection.tool(t, "get_operation", op, "failed")
}

func TestMCPAdminCreationRace(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	u := e.world.ids["alice"]
	d := delegatedIssues{e, u, e.issuedToken(t, u, creationTarget(), "nerve.delegate", false)}
	var ops []planArgs
	for _, key := range []string{"first-site", "second-site"} {
		op, _, _, _ := d.approveAs(t, "manage_workspace", planArgs{"name": key, "slug": key, "organization_size": "11-50", "action": "create", "request_key": key}, "11-50", key)
		ops = append(ops, op)
	}
	gate, done := make(chan struct{}), make(chan int, 2)
	for _, op := range ops {
		go func() {
			<-gate
			done <- mcpToolRequest(t, d.router, d.token, "2026-07-28", "continue_operation", op).Code
		}()
	}
	close(gate)
	for range ops {
		if n := <-done; n != 200 && n != 400 {
			t.Fatal("race status", n)
		}
	}
	if len(queryIDs(t, e.world.pool, "SELECT id FROM workspaces WHERE slug IN ('first-site','second-site') AND organization_size='11-50'")) != 1 || len(queryIDs(t, e.world.pool, "SELECT grant_id FROM oauth_workspace_creations")) != 1 {
		t.Fatal("must create exactly once")
	}
}
func TestMCPAdminWorkspaceSettings(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	op, _, _, _ := d.approveAs(t, "manage_workspace", planArgs{"action": "update", "changes": planArgs{"name": "New name", "timezone": "Asia/Shanghai", "organization_size": "201-500"}}, "New name", "201-500", "Asia/Shanghai")
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, e.world.pool, "SELECT id FROM workspaces WHERE id=$1 AND name='New name' AND timezone='Asia/Shanghai' AND organization_size='201-500'", e.world.acme)) != 1 {
		t.Fatal("settings did not persist")
	}
}
func TestMCPAdminWorkspaceDelete(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.newWorkItem(t)
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	remove := planArgs{"action": "delete"}
	op := d.approved(t, "manage_workspace", remove)
	prepareAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", id), "before.txt", "text/plain", 1)
	d.tool(t, "continue_operation", op, "failed")
	for _, omit := range []string{"F.delete", "X.file"} {
		limited := e.delegateIssues(t, "alice", []string{omit})
		limited.tool(t, "manage_workspace", remove, "failed")
	}
	op, _, _, _ = d.approveAs(t, "manage_workspace", remove, "1 个文件")
	if n := mcpToolRequest(t, d.router, d.token, "2026-07-28", "continue_operation", op).Code; n != 401 {
		t.Fatal("ended grants cannot release data", n)
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM workspaces WHERE id=$1 AND deleted_at IS NOT NULL", w.acme)) != 1 {
		t.Fatal("not deleted")
	}
	if _, err := d.service.Access(t.Context(), d.token); err == nil {
		t.Fatal("grant survived deletion")
	}
}
func TestMCPAdminWorkspaceLeave(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "bob", nil)
	op := d.approved(t, "manage_workspace", planArgs{"action": "leave"})
	if n := mcpToolRequest(t, d.router, d.token, "2026-07-28", "continue_operation", op).Code; n != 401 {
		t.Fatal("ended grant", n)
	}
	if _, err := d.service.Access(t.Context(), d.token); err == nil {
		t.Fatal("grant survived exit")
	}
}

func TestMCPAdminBlockedLeave(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	leave := planArgs{"action": "leave", "request_key": "blocked"}
	d.tool(t, "manage_workspace", leave, "needs_input")
	inboxSQL(t, e, "UPDATE workspace_members SET role=15 WHERE member_id=$1 AND workspace_id=$2", w.ids["wanda"], w.acme)
	d.tool(t, "manage_workspace", leave, "needs_input")
	expectAdminRole(t, w, w.web, "alice", 20, true, 1)
	if len(memberQuery(t, d).Catalog) != 43 {
		t.Fatal("blocked leave affected authority")
	}
}
func TestMCPAdminWorkspaceVisibility(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	q := memberQuery(t, d)
	if len(q.Catalog) != 43 || q.WorkspaceKeys["A.create_workspace"] {
		t.Fatal("workspace authority")
	}
	params := planArgs{"action": "update", "changes": planArgs{"name": "Must not run"}}
	op := d.approved(t, "manage_workspace", params)
	w.send(t, "alice", "POST", "/api/v0/workspaces", `{"name":"Other","slug":"other"}`, 201)
	ws := queryIDs(t, w.pool, "SELECT id FROM workspaces WHERE slug='other'")[0]
	other := delegatedIssues{e, d.user, e.issuedToken(t, d.user, ws, "nerve.delegate", false)}
	other.tool(t, "get_operation", op, "failed")
	inboxSQL(t, e, "UPDATE workspace_members SET role=15 WHERE workspace_id=$1 AND member_id=$2", w.acme, d.user)
	if memberQuery(t, d).WorkspaceKeys["A.update"] {
		t.Fatal("cached right")
	}
	if mcpToolRequest(t, d.router, d.token, "2026-07-28", "manage_workspace", params).Code != 400 {
		t.Fatal("stale settings still callable")
	}
	d.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM workspaces WHERE name='Must not run'")) != 0 {
		t.Fatal("unauthorized update")
	}
}

func TestMCPAdminCreationReceiptRollback(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	u := e.world.ids["alice"]
	d := delegatedIssues{e, u, e.issuedToken(t, u, creationTarget(), "nerve.delegate", false)}
	q := memberQuery(t, d)
	q.Right = "A.create_workspace"
	q.Tool = "manage_workspace"
	q.Args = planArgs{"action": "create", "name": "Proof", "slug": "proof", "organization_size": "Just myself"}
	a, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal("missing grant")
	}
	ctx := d.service.CommandContext(shared.WithActor(t.Context(), a.Actor()), a)
	p, _, err := d.composition.prepareWorkspaceAdmin(ctx, q)
	if err != nil || len(p.Steps) != 1 {
		t.Fatal("missing plan")
	}
	reached := false
	h := mcp.NativeHooks{Binding: q.Binding, OperationID: uuid.NewV7(), Protect: func(context.Context, mcp.NativeImpact) error { return nil },
		Receipt: func(context.Context, mcp.NativeReceipt) error { reached = true; return shared.ErrNotVisible }}
	if _, err := d.composition.applyWorkspaceAdmin(ctx, p.Steps[0].Command, h); err == nil || !reached {
		t.Fatal("missing receipt fault")
	}
	if len(queryIDs(t, e.world.pool, "SELECT id FROM workspaces WHERE slug='proof'")) > 0 || len(queryIDs(t, e.world.pool, "SELECT grant_id FROM oauth_workspace_creations")) > 0 {
		t.Fatal("failure not rolled back")
	}
	d.approved(t, "manage_workspace", q.Args)
}

func TestMCPAdminFutureProjectsAreReadOnly(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	user := w.ids["alice"]
	d := delegatedIssues{e, user, e.targetToken(t, user, w.acme, "nerve.delegate", false, true, nil)}
	id := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Next", "NEXT")
	q := memberQuery(t, d)
	p, ok := q.Project("NEXT", "R.issue")
	if !ok || !p.Keys["R.issue:issue"] || !p.Keys["R.project"] || p.Keys["W.create"] {
		t.Fatal("invalid future read projection", ok)
	}
	if q.AllProjects || !slices.Equal(q.Excluded, []uuid.UUID{id}) {
		t.Fatal("future read cannot authorize whole-workspace effects")
	}
	q.Tool, q.Args = "manage_workspace", planArgs{"action": "delete"}
	if _, _, ok := q.Bind(); ok {
		t.Fatal("future project may be deleted")
	}
	if _, ok := q.Project("WEB", "W.delete"); ok {
		t.Fatal("cross-project effects bypassed future read limits")
	}
}

func TestMCPAdminWorkspaceCascadeDrift(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	for _, change := range []struct {
		name   string
		change func()
	}{
		{"member", func() { w.makeMember(t, "walt", w.web, 15) }},
		{"subscription", func() {
			recv := newReceiver(t, func(received, int) (int, []byte) { return 200, nil })
			w.newHook(t, "wanda", "acme", hookBody(recv.url("/private")))
		}},
		{"issue", func() { w.newWorkItemBy(t, "bob", w.web, `{"name":"After approval"}`) }},
	} {
		t.Run(change.name, func(t *testing.T) {
			op := d.approved(t, "manage_workspace", planArgs{"action": "delete", "request_key": "before-" + change.name})
			change.change()
			d.tool(t, "continue_operation", op, "failed")
			if len(queryIDs(t, w.pool, "SELECT id FROM workspaces WHERE id=$1 AND deleted_at IS NULL", w.acme)) != 1 {
				t.Fatal("deleted on drift")
			}
		})
	}
}
