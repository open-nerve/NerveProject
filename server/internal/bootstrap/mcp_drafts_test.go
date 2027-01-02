package bootstrap

import (
	"encoding/json"
	"fmt"
	"maps"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func draftNative(w *nativeWorld, d draftHTTP, right string) mcp.NativeStep {
	s := w.command(right, uuid.Nil())
	s.Area, s.Resource, s.Revision = "intake", d.ID, d.UpdatedAt.UTC().Format(time.RFC3339Nano)
	s.Payload = json.RawMessage(`{"slug":"acme"}`)
	return s
}

func TestMCPDraftNativePublish(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	d := w.draftIn(t, `{"name":"Plan","priority":"high"}`)
	s := draftNative(w, d, "B.publish")
	w.prepare(t, &s)
	file := draftAsset(t, w.issueWorld, d.ID, false)
	w.stale(t, s)
	if p := w.prepare(t, &s); len(p.Files) != 1 || p.Files[0] != file.Asset.ID {
		t.Fatal("file set")
	}
	w.execute(t, s, true)
	if len(queryIDs(t, w.pool, "SELECT id FROM draft_issues WHERE id=$1 AND deleted_at IS NULL", d.ID)) != 1 {
		t.Fatal("consumed on failure")
	}
	r := w.execute(t, s, false)
	if r.Issue == uuid.Nil() || r.Bindings != 1 || r.Sequence != 1 {
		t.Fatal("publication facts")
	}
	w.stale(t, s)
	if len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE issue_id=$1 AND id=$2", r.Issue, file.Asset.ID)) != 1 {
		t.Fatal("missing attachment")
	}
}

func TestMCPDraftNativePrivateAndPending(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	foreign := createDraftHTTP(t, w.issueWorld, "bob", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Plan"}}`, w.web))
	w.reject(t, draftNative(w, foreign, "B.publish"))
	d := w.draftIn(t, `{"name":"Plan"}`)
	prepareAssetHTTP(t, w.issueWorld, "alice", "DRAFT_ISSUE_ATTACHMENT", attachmentScope("draft", d.ID), "pending.txt", "text/plain", 1)
	w.reject(t, draftNative(w, d, "B.publish"))
	s := draftNative(w, d, "B.delete")
	if p := w.prepare(t, &s); len(p.Files) != 1 {
		t.Fatal("pending deletion missing")
	}
	w.execute(t, s, false)
}

func TestMCPDraftScopeAndMerge(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := w.draftIn(t, `{"name":"Plan","priority":"high"}`)
	createDraftHTTP(t, w, "alice", `{"payload":{"name":"Plan"}}`)
	createDraftHTTP(t, w, "bob", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Plan"}}`, w.web))
	narrow := e.delegateIssues(t, "alice", nil, w.web)
	const tool = "manage_drafts"
	list := narrow.tool(t, tool, map[string]any{"action": "list"}, "ok")
	rows, _ := list["items"].([]any)
	if len(rows) != 1 || list["total"] != float64(1) {
		t.Fatal("draft list exposed foreign or projectless rows")
	}
	row := rows[0].(map[string]any)
	full := e.delegateIssues(t, "alice", nil)
	if full.tool(t, tool, map[string]any{"action": "list"}, "ok")["total"] != float64(2) {
		t.Fatal("workspace draft lost")
	}
	if _, err := w.pool.Exec(t.Context(), `UPDATE draft_issues SET payload=payload||'{"future":{"opaque":55}}'::jsonb WHERE id=$1`, d.ID); err != nil {
		t.Fatal(err)
	}
	args := map[string]any{"action": "update", "draft": row["ref"], "revision": row["revision"], "changes": map[string]any{"title": "revised"}, "request_key": "merge"}
	narrow.tool(t, tool, args, "ok")
	args["request_key"] = "stale"
	narrow.tool(t, tool, args, "needs_input")
	if len(queryIDs(t, w.pool, `SELECT id FROM draft_issues WHERE id=$1 AND payload @> '{"name":"revised","priority":"high","future":{"opaque":55}}'::jsonb`, d.ID)) != 1 {
		t.Fatal("partial summary overwrote stored payload")
	}
}

func draftCommand(t *testing.T, caller delegatedIssues, action string) map[string]any {
	t.Helper()
	data := caller.tool(t, "manage_drafts", map[string]any{"action": "list"}, "ok")
	rows, _ := data["items"].([]any)
	if len(rows) != 1 {
		t.Fatalf("draft count %d", len(rows))
	}
	row, _ := rows[0].(map[string]any)
	return map[string]any{"action": action, "draft": row["ref"], "revision": row["revision"]}
}

func draftReceipt(t *testing.T, data map[string]any) map[string]any {
	t.Helper()
	rows, _ := data["effects"].([]any)
	if len(rows) != 1 {
		t.Fatal("missing receipt")
	}
	row, _ := rows[0].(map[string]any)
	return row
}

func TestMCPDraftPublishConsentAndTransfer(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := w.draftIn(t, fmt.Sprintf(`{"name":"Plan","assignee_ids":[%q],"target_date":"2035-02-26","description_html":%q}`, w.ids["bob"], mentionHTML(w.ids["bob"])))
	f := draftAsset(t, w, d.ID, false)
	const tool = "manage_drafts"
	check := func(omit, action string) {
		t.Helper()
		narrow := e.delegateIssues(t, "alice", []string{omit}, w.web)
		args := draftCommand(t, narrow, action)
		before := draftAssetSnapshot(t, w)
		narrow.tool(t, tool, args, "needs_input")
		if !maps.Equal(before, draftAssetSnapshot(t, w)) {
			t.Fatal("partial change without", omit)
		}
	}
	for _, omit := range []string{"W.assign", "W.schedule", "D.mention", "F.transfer"} {
		check(omit, "publish")
	}
	for _, omit := range []string{"F.delete", "X.file"} {
		check(omit, "delete")
	}
	admin := e.delegateIssues(t, "alice", nil, w.web)
	args := draftCommand(t, admin, "publish")
	op := admin.approved(t, tool, args)
	draftAsset(t, w, d.ID, false)
	before := draftAssetSnapshot(t, w)
	admin.tool(t, "continue_operation", op, "failed")
	if !maps.Equal(before, draftAssetSnapshot(t, w)) {
		t.Fatal("published after file set changed")
	}
	op = admin.approved(t, tool, args)
	first := draftReceipt(t, admin.tool(t, "continue_operation", op, "ok"))
	admin.tool(t, "continue_operation", op, "ok")
	if first["key"] != "WEB-1" || len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE deleted_at IS NULL")) != 1 {
		t.Fatal("publication not exactly once", first["key"])
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM draft_issues WHERE deleted_at IS NULL")) != 0 || len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE issue_id IS NOT NULL AND deleted_at IS NULL")) != 2 {
		t.Fatal("missing consumption or transfer", f.Asset.ID)
	}
}

func TestMCPDraftNoProjectToProject(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	admin := e.delegateIssues(t, "alice", nil)
	const tool = "manage_drafts"
	data := admin.tool(t, tool, map[string]any{"action": "create", "fields": map[string]any{"title": "A new plan"}, "request_key": "fresh"}, "ok")
	rc := draftReceipt(t, data)
	if rc["resource_ref"] == nil || rc["revision"] == nil {
		t.Fatal("no projectless reference")
	}
	d := admin.tool(t, tool, map[string]any{"action": "get", "draft": rc["resource_ref"]}, "ok")["draft"].(map[string]any)
	if d["ready"] != false {
		t.Fatal("missing project")
	}
	args := map[string]any{"action": "update", "draft": rc["resource_ref"], "revision": rc["revision"], "changes": map[string]any{"project": "WEB"}, "request_key": "move"}
	rc = draftReceipt(t, admin.tool(t, tool, args, "ok"))
	d = admin.tool(t, tool, map[string]any{"action": "get", "draft": rc["resource_ref"]}, "ok")["draft"].(map[string]any)
	if d["project"] != "WEB" || d["ready"] != true || len(queryIDs(t, w.pool, "SELECT id FROM draft_issues WHERE project_id=$1 AND deleted_at IS NULL", w.web)) != 1 {
		t.Fatal("move failed")
	}
}

func TestMCPDraftMoveBothEnds(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Mobile", "OPS")
	d := w.draftIn(t, `{"name":"Plan"}`)
	const tool = "manage_drafts"
	move := func(caller delegatedIssues, to string) map[string]any {
		t.Helper()
		args := draftCommand(t, caller, "update")
		args["changes"] = map[string]any{"project": to}
		args["request_key"] = "move-" + to
		return args
	}
	narrow := e.delegateIssues(t, "alice", nil, w.web)
	narrow.tool(t, tool, move(narrow, "OPS"), "failed")
	caller := e.delegateIssues(t, "alice", []string{"F.transfer"}, w.web, ops)
	caller.tool(t, tool, move(caller, "OPS"), "ok")
	f := draftAsset(t, w, d.ID, false)
	before := draftAssetSnapshot(t, w)
	caller.tool(t, tool, move(caller, "WEB"), "needs_input")
	if !maps.Equal(before, draftAssetSnapshot(t, w)) {
		t.Fatal("file moved without consent")
	}
	admin := e.delegateIssues(t, "alice", nil, w.web, ops)
	op := admin.approved(t, tool, move(admin, "WEB"))
	result := draftReceipt(t, admin.tool(t, "continue_operation", op, "ok"))
	if result["resource_ref"] == nil || len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE id=$1 AND draft_issue_id=$2 AND project_id=$3 AND deleted_at IS NULL", f.Asset.ID, d.ID, w.web)) != 1 {
		t.Fatal("new project missing file or receipt")
	}
	op = admin.approved(t, tool, draftCommand(t, admin, "delete"))
	admin.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE id=$1 AND deleted_at IS NOT NULL", f.Asset.ID)) != 1 {
		t.Fatal("draft file was not deleted")
	}
}

func TestMCPDraftMemberAndDefault(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	const tool = "manage_drafts"
	createDraftHTTP(t, w, "bob", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Proposal","priority":"high"}}`, w.web))
	bobDefaultAssignee(t, w)
	limited := e.delegateIssues(t, "bob", []string{"W.default"}, w.web)
	limited.tool(t, tool, draftCommand(t, limited, "publish"), "needs_input")
	bob := e.delegateIssues(t, "bob", nil, w.web)
	op := bob.approved(t, tool, draftCommand(t, bob, "publish"))
	bob.tool(t, "continue_operation", op, "ok")
	bob.tool(t, "get_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM issue_assignees WHERE project_id=$1 AND assignee_id=$2 AND deleted_at IS NULL", w.web, w.ids["bob"])) != 1 {
		t.Fatal("default assignee lost")
	}
}

func TestMCPDraftPagedAndLarge(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	for n := range 7 {
		w.draftIn(t, fmt.Sprintf(`{"name":"%d%s"}`, n, strings.Repeat("长", 225)))
	}
	d := e.delegateIssues(t, "alice", nil, w.web)
	args := map[string]any{"action": "list", "project": "WEB"}
	view, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", "manage_drafts", args)
	if view["status"] != "ok" || view["truncated"] != true {
		t.Fatal("long titles discarded the first page", view["code"])
	}
	next, _ := view["next"].(map[string]any)
	rest, _ := next["arguments"].(map[string]any)
	if rest == nil {
		t.Fatal("cannot continue")
	}
	last := d.tool(t, "manage_drafts", rest, "ok")
	rows, _ := last["items"].([]any)
	if len(rows) != 1 || last["total"] != float64(7) {
		t.Fatal("lost draft page")
	}
	delete(rest, "project")
	d.tool(t, "manage_drafts", rest, "needs_input")
}
