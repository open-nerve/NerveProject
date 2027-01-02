package bootstrap

import (
	"testing"
	"time"
)

func TestMCPCalledContext(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.newWorkItem(t)
	createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	listSeedSQL(t, w, "UPDATE users SET display_name='Sample Bob',first_name='Sample' WHERE id=$1", w.ids["bob"])
	d := e.delegateIssues(t, "alice", nil)
	for _, need := range []string{"time", "projects"} {
		d.tool(t, "get_context", map[string]any{"need": need}, "ok")
	}
	d.tool(t, "find_people", map[string]any{"purpose": "mention", "project": "WEB", "query": "me"}, "ok")
	d.tool(t, "find_people", map[string]any{"purpose": "add_to_project", "project": "OPS", "query": "Sample Bob"}, "ok")
	d.tool(t, "get_issue", map[string]any{"issue": "WEB-1", "include": []any{"versions"}}, "ok")
}

func TestMCPCalledIssueWrites(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.newWorkItem(t)
	w.newWorkItemIn(t, w.web, `{"name":"Finished","state_id":"`+w.done.String()+`"}`)
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "update_issue", map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "high"}, "request_key": "first"}, "ok")
	batch := map[string]any{"issues": []any{"WEB-1", "WEB-2"}, "changes": map[string]any{"priority": "urgent"}, "request_key": "second"}
	d.tool(t, "continue_operation", d.approved(t, "batch_update_issues", batch), "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE project_id=$1 AND priority='urgent'", w.web)) != 2 {
		t.Fatal("incomplete patch")
	}
	children := map[string]any{"parent": "WEB-1", "new_children": []any{map[string]any{"title": "Child A"}, map[string]any{"title": "Child B"}}, "request_key": "split"}
	d.tool(t, "continue_operation", d.approved(t, "split_issue", children), "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE project_id=$1 AND parent_id IS NOT NULL", w.web)) != 2 {
		t.Fatal("children")
	}
	for _, action := range []string{"archive", "unarchive"} {
		d.tool(t, "archive_or_delete_issue", map[string]any{"action": action, "issue": "WEB-2", "request_key": action}, "ok")
	}
}

func TestMCPCalledPlans(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	w.endedCycle(t)
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "manage_module", map[string]any{"action": "create", "name": "Phase", "status": "completed", "project": "WEB", "request_key": "new"}, "ok")
	for _, kind := range []string{"cycle", "module"} {
		d.tool(t, "get_project", map[string]any{"project": "WEB", "include": kind + "s"}, "ok")
		archived := false
		for _, action := range []string{"archive", "unarchive", "delete"} {
			rows := planningRows(t, d, kind, archived)
			if len(rows) != 1 {
				t.Fatalf("%s %s: want one eligible row", kind, action)
			}
			ref := rows[0].(map[string]any)["ref"]
			op := d.approved(t, "manage_"+kind, map[string]any{"action": action, kind: ref, "request_key": kind + action})
			d.tool(t, "continue_operation", op, "ok")
			archived = action == "archive"
		}
		if len(planningRows(t, d, kind, false))+len(planningRows(t, d, kind, true)) != 0 {
			t.Fatal("not deleted")
		}
	}
}

func TestMCPCalledNotifications(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	seedInbox(t, e, "all", 1, e.world.web)
	d := e.delegateIssues(t, "alice", nil)
	for _, action := range []string{"read", "unread", "snooze", "unsnooze", "archive", "unarchive"} {
		rows := d.tool(t, "get_notifications", map[string]any{"archived": action == "unarchive", "snoozed": action == "unsnooze"}, "ok")["items"].([]any)
		if len(rows) != 1 {
			t.Fatal("missing notification before", action)
		}
		args := map[string]any{"action": action, "refs": []any{rows[0].(map[string]any)["ref"]}, "request_key": "notification-" + action}
		if action == "snooze" {
			args["until"] = e.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339)
		}
		d.tool(t, "update_notifications", args, "ok")
	}
}

func TestMCPCalledFolders(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	const tool = "organize_shortcuts"
	d.tool(t, tool, map[string]any{"action": "folder", "name": "First", "request_key": "folder"}, "ok")
	folder := d.tool(t, tool, map[string]any{"action": "favorites"}, "ok")["items"].([]any)[0].(map[string]any)["ref"]
	d.tool(t, tool, map[string]any{"action": "rename", "target": folder, "name": "Second", "request_key": "rename"}, "ok")
	project := d.tool(t, "get_project", map[string]any{"project": "WEB", "include": "settings"}, "ok")["ref"]
	d.tool(t, tool, map[string]any{"action": "add", "target": project, "request_key": "add"}, "ok")
	for _, raw := range d.tool(t, tool, map[string]any{"action": "favorites"}, "ok")["items"].([]any) {
		item := raw.(map[string]any)
		if item["kind"] == "project" {
			project = item["ref"]
		}
	}
	d.tool(t, tool, map[string]any{"action": "move", "target": project, "folder": folder, "request_key": "move"}, "ok")
}
