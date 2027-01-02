package bootstrap

import (
	"fmt"
	"slices"
	"testing"
	"uuid"
)

func TestMCPShortcuts(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	const tool = "organize_shortcuts"
	d.tool(t, tool, map[string]any{"action": "folder", "name": "Now", "request_key": "now"}, "ok")
	list := d.tool(t, tool, map[string]any{"action": "favorites"}, "ok")
	items, ok := list["items"].([]any)
	if !ok || len(items) != 1 {
		t.Fatal("folder not found")
	}
	folder := items[0].(map[string]any)["ref"]
	ref := d.tool(t, "get_project", map[string]any{"project": "WEB", "include": "settings"}, "ok")["ref"]
	d.tool(t, tool, map[string]any{"action": "add", "target": ref, "folder": folder, "request_key": "add"}, "ok")
	d.tool(t, tool, map[string]any{"action": "record", "target": ref, "request_key": "record"}, "ok")
	visited := d.tool(t, tool, map[string]any{"action": "recent"}, "ok")
	if visited["total"] != float64(1) {
		t.Fatal("recent count")
	}
	d.tool(t, "continue_operation", d.approved(t, tool, map[string]any{"action": "remove", "target": folder, "request_key": "clear"}), "ok")
	if d.tool(t, tool, map[string]any{"action": "favorites"}, "ok")["total"] != float64(0) {
		t.Fatal("incomplete folder removal")
	}
}

func TestMCPShortcutsLimited(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS")
	for _, id := range []uuid.UUID{w.web, ops} {
		w.favorID(t, "alice", "acme", fmt.Sprintf(`{"entity_type":"project","entity_id":%q}`, id))
		w.visit(t, "alice", "project", id)
	}
	w.favorID(t, "alice", "acme", `{"entity_type":"folder","name":"Staff"}`)
	d := e.delegateIssues(t, "alice", nil, w.web)
	for _, act := range []string{"favorites", "recent"} {
		items := d.tool(t, "organize_shortcuts", map[string]any{"action": act}, "ok")
		if items["total"] != float64(1) || items["items"].([]any)[0].(map[string]any)["name"] != "Web" {
			t.Error("unrestricted shortcut list", act, items["total"])
		}
	}
	if len(w.listedTargets(t, "alice", "acme")) != 2 || len(w.listedFavoriteIDs(t, "alice", "acme")) != 3 {
		t.Fatal("read wrote navigation")
	}
	ref := d.tool(t, "get_project", map[string]any{"project": "WEB", "include": "settings"}, "ok")["ref"]
	d.rejectPersonal(t, "organize_shortcuts", map[string]any{"action": "record", "target": ref, "request_key": "cross-visit"})
	d.rejectPersonal(t, "display_preferences", map[string]any{"action": "get", "target": "workspace"})
	d.rejectPersonal(t, "display_preferences", map[string]any{"action": "get", "target": "OPS"})
	d.rejectPersonal(t, "save_view", map[string]any{"action": "create", "filters": planArgs{"priority": "high"}, "name": "Shared", "request_key": "workspace"})
	if len(w.listedTargets(t, "alice", "acme")) != 2 || w.listedTargets(t, "alice", "acme")[0] != ops {
		t.Fatal("visit re-ordered")
	}
}

func (d delegatedIssues) rejectPersonal(t *testing.T, name string, args map[string]any) {
	t.Helper()
	w := mcpToolRequest(t, d.router, d.token, "2026-07-28", name, args)
	if w.Code == 400 || w.Code == 403 {
		return
	}
	reply := mcpResult(t, w, 200, 0)
	answer, ok := reply.Result["structuredContent"].(map[string]any)
	if !ok || answer["status"] != "failed" && answer["status"] != "needs_input" || answer["written"] == true {
		t.Fatal("refusal", name, answer["status"])
	}
}

func TestMCPShortcutsTrimAndCascade(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS")
	folder := w.favorID(t, "alice", "acme", `{"entity_type":"folder","name":"Full team"}`)
	for _, p := range []uuid.UUID{ops, w.web} {
		w.favorID(t, "alice", "acme", fmt.Sprintf(`{"entity_type":"project","entity_id":%q,"parent_id":%q}`, p, folder))
	}
	w.visit(t, "alice", "project", ops)
	for i := range 19 {
		item := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Page %d"}`, i))
		w.visit(t, "alice", "issue", item)
	}
	limited := e.delegateIssues(t, "alice", nil, w.web)
	project := planArgs{"project": "WEB", "include": "settings"}
	ref := limited.tool(t, "get_project", project, "ok")["ref"]
	limited.rejectPersonal(t, "organize_shortcuts", planArgs{"action": "record", "target": ref, "request_key": "limited"})
	rows := limited.tool(t, "organize_shortcuts", planArgs{"action": "favorites"}, "ok")
	if rows["total"] != float64(1) || rows["items"].([]any)[0].(planArgs)["folder"] != nil {
		t.Fatal("leaked folder")
	}
	visits := w.listedTargets(t, "alice", "acme")
	if len(visits) != 20 || visits[19] != ops {
		t.Fatal("limited trim")
	}
	full := e.delegateIssues(t, "alice", nil)
	ref = full.tool(t, "get_project", project, "ok")["ref"]
	full.tool(t, "organize_shortcuts", planArgs{"action": "record", "target": ref, "request_key": "all"}, "ok")
	visits = w.listedTargets(t, "alice", "acme")
	if len(visits) != 20 || visits[0] != w.web || slices.Contains(visits, ops) {
		t.Fatal("unexpected trim")
	}
	rows = full.tool(t, "organize_shortcuts", planArgs{"action": "favorites"}, "ok")
	for _, raw := range rows["items"].([]any) {
		row := raw.(planArgs)
		if row["kind"] != "folder" {
			continue
		}
		full.tool(t, "continue_operation", full.approved(t, "organize_shortcuts", planArgs{"action": "remove", "target": row["ref"], "request_key": "clear-team"}), "ok")
	}
	if len(w.listedFavoriteIDs(t, "alice", "acme")) != 0 {
		t.Fatal("missing cascade")
	}
}
