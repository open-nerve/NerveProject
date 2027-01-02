package bootstrap

import (
	"fmt"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func TestMCPModuleLinksRequireAPlan(t *testing.T) {
	t.Parallel()
	q := mcp.Query{Tool: "plan_overview", Right: "R.module", Args: planArgs{"project": "WEB", "kind": "module", "include": "links"}}
	_, answer, err := (composition{}).planOverview(t.Context(), q)
	if err != nil || answer.Status != "needs_input" || answer.Code != "invalid_filter" {
		t.Fatalf("link expansion without plan should explain how to select a module: %+v %v", answer, err)
	}
}

func planningRows(t *testing.T, d delegatedIssues, kind string, archived bool) []any {
	t.Helper()
	data := d.tool(t, "plan_overview", map[string]any{"project": "WEB", "kind": kind, "archived": archived}, "ok")
	list, ok := data["items"].([]any)
	if !ok {
		t.Fatal("planning list missing")
	}
	return list
}

func planningRow(t *testing.T, d delegatedIssues, kind, name string) map[string]any {
	t.Helper()
	for _, raw := range planningRows(t, d, kind, false) {
		row, ok := raw.(map[string]any)
		if ok && row["name"] == name && row["ref"] != "" {
			return row
		}
	}
	t.Fatal("missing planning item")
	return nil
}

func TestMCPPlanningLifecycle(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "manage_cycle", map[string]any{"action": "create", "project": "WEB", "name": "Draft", "request_key": "draft"}, "ok")
	c := planningRow(t, d, "cycle", "Draft")
	d.tool(t, "manage_cycle", map[string]any{"action": "update", "cycle": c["ref"], "changes": map[string]any{"name": "Spring"}, "request_key": "rename"}, "ok")
	w.endedCycle(t)
	ended := planningRow(t, d, "cycle", "Ended 1")
	start := d.approved(t, "manage_cycle", map[string]any{"action": "archive", "cycle": ended["ref"], "request_key": "archive"})
	d.tool(t, "continue_operation", start, "ok")
	if len(planningRows(t, d, "cycle", true)) != 1 || len(planningRows(t, d, "cycle", false)) != 1 {
		t.Fatal("cycle archive")
	}
	d.tool(t, "manage_module", map[string]any{"action": "create", "project": "WEB", "name": "Shipping", "request_key": "ship"}, "ok")
	m := planningRow(t, d, "module", "Shipping")
	d.tool(t, "manage_web_links", map[string]any{"action": "add", "parent": m["ref"], "url": "https://example.invalid/reference", "request_key": "link"}, "ok")
	data := d.tool(t, "plan_overview", map[string]any{"project": "WEB", "kind": "module", "plan": m["ref"], "include": "all"}, "ok")
	links, ok := data["links"].([]any)
	if !ok || len(links) != 1 || data["snapshot"] != nil {
		t.Fatal("module links or progress")
	}
	if links[0].(planArgs)["ref"] == nil {
		t.Fatal("module link must expose the reference used by manage_web_links")
	}
	remove := planArgs{"action": "delete", "parent": m["ref"], "link_ref": links[0].(planArgs)["ref"], "request_key": "remove-link"}
	op, _, _, _ := d.approveAs(t, "manage_web_links", remove, "WEB", "Shipping", "https://example.invalid/reference")
	d.tool(t, "continue_operation", op, "ok")
}

func TestMCPPlanningOwnOnlyAndClosed(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	src := w.draftCycleNamed(t, "Source")
	dst := w.draftCycleNamed(t, "Target")
	for _, user := range []string{"alice", "bob"} {
		w.newWorkItemBy(t, user, w.web, fmt.Sprintf(`{"name":"Done","cycle_id":%q,"state_id":%q}`, src, w.done))
	}
	w.send(t, "alice", "PATCH", "/api/v0/cycles/"+src.String(), `{"start_date":"2001-05-01","end_date":"2001-05-11"}`, 200)
	w.send(t, "alice", "POST", "/api/v0/cycles/"+src.String()+"/transfer-issues", fmt.Sprintf(`{"target_cycle_id":%q}`, dst), 200)
	member := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["bob"])[0]
	w.send(t, "alice", "PATCH", "/api/v0/workspace-members/"+member.String(), `{"role":5}`, 200)
	bob := e.delegateIssues(t, "bob", nil, w.web)
	row := planningRow(t, bob, "cycle", "Source")
	if row["snapshot"] != nil || row["live"].(map[string]any)["total_issues"] != float64(1) {
		t.Fatal("guest statistics")
	}
	bob.rejectPersonal(t, "manage_cycle", planArgs{"action": "create", "project": "WEB", "name": "Private", "request_key": "guest-create"})
	bob.rejectPersonal(t, "organize_shortcuts", planArgs{"action": "favorites"})
	admin := e.delegateIssues(t, "alice", nil)
	full := planningRow(t, admin, "cycle", "Source")
	if full["snapshot"] == nil || full["live"].(planArgs)["total_issues"] != float64(2) {
		t.Fatal("full progress")
	}
	admin.tool(t, "get_brief", planArgs{"focus": "cycle", "project": "WEB", "cycle": full["ref"]}, "ok")
	admin.tool(t, "continue_operation", admin.approved(t, "manage_cycle", planArgs{"action": "archive", "cycle": full["ref"], "request_key": "old-cycle"}), "ok")
	admin.rejectPersonal(t, "manage_cycle", planArgs{"action": "create", "project": "WEB", "name": "Conflict", "start": "2001-05-05", "end": "2001-05-12", "request_key": "overlap"})
	w.changeProject(t, w.web, `{"cycle_view":false}`)
	admin.rejectPersonal(t, "plan_overview", planArgs{"kind": "cycle", "project": "WEB"})
	admin.tool(t, "plan_overview", planArgs{"kind": "cycle", "project": "WEB", "plan": full["ref"]}, "ok")
}

func TestMCPPlanningMembershipReplace(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnModulesOn(t, w.web)
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	d.tool(t, "manage_module", planArgs{"action": "create", "project": "WEB", "name": "People", "lead": "me", "members": []any{"me"}, "request_key": "team"}, "ok")
	m := planningRow(t, d, "module", "People")
	update := planArgs{"action": "update", "module": m["ref"], "changes": planArgs{"members": []any{}}, "request_key": "replace"}
	d.rejectPersonal(t, "manage_module", update)
	update["revision"] = m["revision"]
	update["request_key"] = "replace-new"
	op, _, _, _ := d.approveAs(t, "manage_module", update, "WEB", "People", "完整成员", "1 人", "清空")
	d.tool(t, "continue_operation", op, "ok")
	info := d.tool(t, "plan_overview", planArgs{"kind": "module", "project": "WEB", "plan": m["ref"]}, "ok")
	if len(info["members"].([]any)) != 0 || info["lead"] == nil || info["revision"] == m["revision"] {
		t.Fatal("membership replacement")
	}
	update["request_key"] = "again"
	d.rejectPersonal(t, "manage_module", update)
}

func TestMCPPlanningProjectBoundary(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	w.adminGuest(t)
	w.draftCycleNamed(t, "Wave One")
	w.draftCycleNamed(t, "Wave Two")
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "manage_cycle", planArgs{"action": "update", "cycle": "Wave", "changes": planArgs{"name": "Pick"}, "request_key": "ambiguous"}, "needs_input")
	d.rejectPersonal(t, "manage_module", planArgs{"action": "create", "project": "WEB", "name": "People", "lead": "absent", "request_key": "absent"})
	guest := e.delegateIssues(t, "walt", nil, w.web)
	guest.rejectPersonal(t, "manage_cycle", planArgs{"action": "create", "project": "WEB", "name": "New", "request_key": "guest-admin"})
	w.send(t, "alice", "POST", "/api/v0/projects/"+w.web.String()+"/archive", "", 200)
	d.rejectPersonal(t, "plan_overview", planArgs{"project": "WEB", "kind": "cycle"})
}
