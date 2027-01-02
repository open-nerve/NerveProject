package bootstrap

import (
	"encoding/json"
	"testing"
)

func TestMCPPreferences(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	d := e.delegateIssues(t, "alice", nil)
	d.tool(t, "manage_cycle", map[string]any{"action": "create", "project": "WEB", "name": "Page", "request_key": "cycle"}, "ok")
	d.tool(t, "manage_module", map[string]any{"action": "create", "project": "WEB", "name": "Page", "request_key": "module"}, "ok")
	for k, target := range map[string]any{"workspace": "workspace", "project": "WEB", "cycle": planningRow(t, d, "cycle", "Page")["ref"], "module": planningRow(t, d, "module", "Page")["ref"]} {
		const tool = "display_preferences"
		get := map[string]any{"action": "get", "target": target}
		before := d.tool(t, tool, get, "ok")
		changes := map[string]any{"display_properties": map[string]any{"priority": false}}
		if k == "workspace" {
			changes = map[string]any{"navigation_project_limit": 7}
		}
		patch := map[string]any{"action": "update", "target": target, "revision": before["revision"], "changes": changes, "request_key": "patch-" + k}
		d.tool(t, tool, patch, "ok")
		after := d.tool(t, tool, get, "ok")
		if before["revision"] == after["revision"] {
			t.Fatal("preference revision", k)
		}
		patch["request_key"] = "stale-" + k
		d.tool(t, tool, patch, "needs_input")
	}
}

func TestMCPPreferencesKeepBaseRevision(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	for _, group := range []string{"state_id", "priority"} {
		before := d.tool(t, "display_preferences", map[string]any{"action": "get", "target": "WEB"}, "ok")
		d.tool(t, "display_preferences", map[string]any{"action": "update", "target": "WEB", "revision": before["revision"], "request_key": "change-" + group,
			"changes": map[string]any{"display_filters": map[string]any{"group_by": group}}}, "ok")
	}
	after := d.tool(t, "display_preferences", map[string]any{"action": "get", "target": "WEB"}, "ok")
	if after["display_filters"].(map[string]any)["group_by"] != "priority" {
		t.Fatal("wrong grouping")
	}
}

func TestMCPPreferencesCompetingLayout(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	const tool = "display_preferences"
	get := planArgs{"action": "get", "target": "WEB"}
	before := d.tool(t, tool, get, "ok")
	req := planArgs{"action": "update", "target": "WEB", "request_key": "replace", "revision": before["revision"],
		"changes": planArgs{"replace": true, "display_properties": planArgs{"priority": false}}}
	cont := d.approved(t, tool, req)
	props := before["display_properties"].(planArgs)
	props["link"] = false
	raw, err := json.Marshal(planArgs{"display_properties": props})
	if err != nil {
		t.Fatal(err)
	}
	w.send(t, "alice", "PATCH", "/api/v0/me/projects/"+w.web.String()+"/preferences", string(raw), 200)
	d.tool(t, "continue_operation", cont, "failed")
	current := d.tool(t, tool, get, "ok")["display_properties"].(planArgs)
	if current["link"] != false || current["priority"] != true {
		t.Fatal("concurrent update overwritten")
	}
	other := e.delegateIssues(t, "bob", nil, w.web)
	if other.tool(t, tool, get, "ok")["display_properties"].(planArgs)["link"] != true {
		t.Fatal("cross-account change")
	}
	other.rejectPersonal(t, tool, req)
}
