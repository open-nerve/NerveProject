package bootstrap

import "testing"

// A workspace-wide connection can have older or narrower field ceilings
// on one project. It must still serve explicitly permitted project drafts.
func TestMCPDraftCoverage(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	side := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Side", "SIDE")
	w.draftIn(t, `{"name":"Project draft"}`)
	d := e.delegateIssues(t, "alice", nil)
	const tool = "manage_drafts"
	create := planArgs{"action": "create", "fields": planArgs{"title": "Personal"}, "request_key": "personal"}
	original := draftReceipt(t, d.tool(t, tool, create, "ok"))
	get := planArgs{"action": "get", "draft": original["resource_ref"]}
	d.tool(t, tool, get, "ok")
	access, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal(err)
	}
	limit := func(key string) {
		inboxSQL(t, e, "UPDATE oauth_project_limits SET rights=array_remove(rights,$1) WHERE grant_id=$2 AND project_id=$3", key, access.Grant.ID, side)
	}
	limit("B.list:action")
	list := d.tool(t, tool, planArgs{"action": "list"}, "ok")
	rows := list["items"].([]any)
	if list["total"] != float64(1) || len(rows) != 1 || rows[0].(planArgs)["project"] != "WEB" {
		t.Errorf("list includes unassigned drafts from an incomplete grant: total=%v", list["total"])
	}
	// List and get have independent grants.
	d.tool(t, tool, get, "ok")
	limit("B.get:draft")
	checkRead, _, _ := mcpToolHTTP(t, e.router, d.token, "2026-07-28", tool, get)
	if checkRead["status"] != "failed" {
		t.Errorf("direct lookup status=%v", checkRead["status"])
	}
	replay := draftReceipt(t, d.tool(t, tool, create, "ok"))
	if replay["resource_ref"] != nil || replay["revision"] != nil {
		t.Error("receipt restored draft access after removal")
	}
	limit("B.create:fields.title")
	create["request_key"] = "new-unassigned"
	out, _, _ := mcpToolHTTP(t, e.router, d.token, "2026-07-28", tool, create)
	if out["status"] != "failed" || out["written"] != false {
		t.Errorf("unassigned creation status=%v", out["status"])
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM draft_issues WHERE project_id IS NULL AND deleted_at IS NULL")) != 1 {
		t.Error("unexpected unassigned draft written")
	}
	create["project"] = "WEB"
	create["request_key"] = "still-local"
	local := draftReceipt(t, d.tool(t, tool, create, "ok"))
	if local["resource_ref"] == nil {
		t.Error("local grant lost after narrowing an unrelated project")
	}
}
