package bootstrap

import (
	"fmt"
	"testing"
	"uuid"
)

func TestMCPViewsOwnerAndFilters(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.changeProject(t, w.web, `{"issue_views_view":true}`)
	w.newWorkItemIn(t, w.web, `{"name":"High","priority":"high"}`)
	w.newWorkItemIn(t, w.web, `{"name":"Low","priority":"low"}`)
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "save_view", map[string]any{"action": "create", "project": "WEB", "name": "High", "filters": map[string]any{"priority": "high"}, "request_key": "view"}, "ok")
	rows := d.tool(t, "use_view", map[string]any{"action": "list", "project": "WEB"}, "ok")
	items, ok := rows["items"].([]any)
	if !ok || len(items) != 1 {
		t.Fatal("view list")
	}
	ref := items[0].(map[string]any)["ref"]
	results := d.tool(t, "use_view", map[string]any{"action": "run", "view": ref}, "ok")
	if results["total"] != float64(1) {
		t.Fatal("view was broadened")
	}
	d.tool(t, "save_view", map[string]any{"action": "update", "view": ref, "changes": map[string]any{"name": "Top"}, "request_key": "rename"}, "ok")
	d.tool(t, "continue_operation", d.approved(t, "save_view", map[string]any{"action": "delete", "view": ref, "request_key": "discard"}), "ok")
	d.tool(t, "use_view", map[string]any{"action": "run", "view": ref}, "failed")
}

func TestMCPViewsNoWideningOrQuasiOwnership(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.changeProject(t, w.web, `{"issue_views_view":true}`)
	w.newWorkItemIn(t, w.web, `{"name":"Visible"}`)
	v, _ := w.newView(t, "bob", projectViewsPath(w.web), fmt.Sprintf(`{"name":"Lost","filters":{"label_id":[%q]}}`, uuid.NewV7()))
	d := e.delegateIssues(t, "alice", nil)
	rows := d.tool(t, "use_view", map[string]any{"action": "list", "project": "WEB"}, "ok")
	ref := rows["items"].([]any)[0].(map[string]any)["ref"]
	d.tool(t, "use_view", map[string]any{"action": "run", "view": ref}, "needs_input")
	d.rejectPersonal(t, "save_view", map[string]any{"action": "update", "view": ref, "changes": map[string]any{"name": "Stolen"}, "request_key": "steal"})
	got, _ := w.readView(t, "bob", v.ID)
	if got.Name != "Lost" {
		t.Fatal("admin was allowed to edit another user's view")
	}
}

func TestMCPViewsWorkspaceOwnership(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	alice := e.delegateIssues(t, "alice", nil)
	const tool = "save_view"
	alice.tool(t, tool, planArgs{"action": "create", "filters": planArgs{"priority": "high"}, "name": "Shared", "request_key": "create"}, "ok")
	list := func(d delegatedIssues) []any {
		return d.tool(t, "use_view", planArgs{"action": "list"}, "ok")["items"].([]any)
	}
	rows := list(alice)
	if len(rows) != 1 {
		t.Fatal("workspace view list")
	}
	ref := rows[0].(planArgs)["ref"]
	alice.tool(t, tool, planArgs{"action": "update", "view": ref, "changes": planArgs{"name": "Updated"}, "request_key": "edit"}, "ok")
	member := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["bob"])[0]
	w.send(t, "alice", "PATCH", "/api/v0/workspace-members/"+member.String(), `{"role":5}`, 200)
	guest := e.delegateIssues(t, "bob", nil, w.web)
	guest.rejectPersonal(t, tool, planArgs{"action": "create", "filters": planArgs{"priority": "high"}, "name": "Default", "request_key": "guest-shared"})
	alice.tool(t, "continue_operation", alice.approved(t, tool, planArgs{"action": "delete", "view": ref, "request_key": "remove"}), "ok")
	if len(list(alice)) != 0 {
		t.Fatal("workspace view not deleted")
	}
}
