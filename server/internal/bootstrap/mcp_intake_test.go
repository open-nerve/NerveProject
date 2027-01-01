package bootstrap

import (
	"fmt"
	"maps"
	"slices"
	"testing"
	"time"
	"uuid"
)

func TestMCPIntakeEffectiveStatusAndGuest(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	pending := w.submit(t, "bob", `{"name":"Mine"}`).ID
	snoozed := w.submit(t, "alice", `{"name":"snooze"}`).ID
	until := time.Now().UTC().Add(2 * time.Hour).Truncate(time.Second)
	w.triage(t, "alice", snoozed, snoozedTill(until), 200)
	for _, status := range []string{"accepted", "declined"} {
		submission := w.submit(t, "alice", `{"name":"review"}`)
		w.triage(t, "alice", submission.ID, fmt.Sprintf(`{"status":%q}`, status), 200)
	}
	dup := w.submit(t, "alice", `{"name":"duplicate"}`).ID
	w.triage(t, "alice", dup, duplicateOf(w.newWorkItem(t)), 200)
	admin := e.delegateIssues(t, "alice", nil)
	rows := admin.tool(t, "list_intake", map[string]any{"project": "WEB"}, "ok")
	if rows["total"] != float64(5) {
		t.Fatal("missing intake states")
	}
	for _, status := range []string{"pending", "snoozed", "accepted", "declined", "duplicate"} {
		view := admin.tool(t, "list_intake", map[string]any{"project": "WEB", "status": status}, "ok")
		if view["total"] != float64(1) {
			t.Fatal("incorrect effective status", status)
		}
	}
	for _, key := range []string{"WEB-3", "WEB-4", "WEB-5"} {
		admin.tool(t, "edit_intake", map[string]any{"action": "delete", "issue": key}, "needs_input")
	}
	count := admin.tool(t, "list_intake", nil, "ok")
	if count["pending"] != float64(1) {
		t.Fatal("historical rows counted as pending")
	}
	member := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"])[0]
	w.send(t, "alice", "PATCH", "/api/v0/project-members/"+member.String(), `{"role":5}`, 200)
	guest := e.delegateIssues(t, "bob", nil, w.web)
	own := guest.tool(t, "list_intake", map[string]any{"project": "WEB"}, "ok")
	if own["total"] != float64(1) {
		t.Fatal("guest saw hidden rows", pending)
	}
	guest.tool(t, "edit_intake", map[string]any{"issue": "WEB-1", "action": "update", "changes": map[string]any{"title": "mine updated"}, "request_key": "edit"}, "ok")
	if _, err := w.pool.Exec(t.Context(), "UPDATE intake_issues SET snoozed_till=clock_timestamp() WHERE issue_id=$1", snoozed); err != nil {
		t.Fatal(err)
	}
	boundary := admin.tool(t, "list_intake", nil, "ok")
	if boundary["pending"] != float64(2) {
		t.Fatal("snooze not pending at exact boundary")
	}
}

func TestMCPIntakeAcceptedInvalidatesDelete(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.submitted(t)
	admin := e.delegateIssues(t, "alice", nil)
	op := admin.approved(t, "edit_intake", map[string]any{"action": "delete", "issue": "WEB-1"})
	w.triage(t, "alice", id, `{"status":"accepted"}`, 200)
	admin.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM intake_issues WHERE issue_id=$1 AND deleted_at IS NULL AND status='accepted'", id)) != 1 {
		t.Fatal("accepted record deleted")
	}
}

func TestMCPIntakeNativeCommands(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	s := w.command("W.submit", uuid.Nil())
	s.Title, s.Area = "Feedback", "intake"
	w.reject(t, s)
	w.intakeOn(t)
	bobDefaultAssignee(t, w.issueWorld)
	if impact := w.prepare(t, &s); !impact.DefaultAssignee || !slices.Equal(impact.Assignees, []uuid.UUID{w.ids["bob"]}) {
		t.Fatal("unfrozen assignment")
	}
	w.execute(t, s, true)
	receipt := w.execute(t, s, false)
	if receipt.Issue == uuid.Nil() || receipt.Sequence != 1 || receipt.Subscriptions != 2 {
		t.Fatal("submission effects")
	}
	edit := w.command("W.edit_intake", receipt.Issue)
	edit.Area, edit.Title = "intake", "Revised"
	if !w.run(t, edit).Changed {
		t.Fatal("not edited")
	}
	remove := w.command("W.delete_intake", receipt.Issue)
	remove.Area = "intake"
	w.prepare(t, &remove)
	w.execute(t, remove, true)
	w.triage(t, "alice", receipt.Issue, `{"status":"accepted"}`, 200)
	w.stale(t, remove)
	w.reject(t, edit)
}

func TestMCPIntakeAttachmentConsent(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.submitted(t)
	uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", id), "report.txt", "text/plain", []byte("evidence"))
	args := map[string]any{"issue": "WEB-1", "action": "delete"}
	for _, omit := range []string{"F.delete", "X.file"} {
		d := e.delegateIssues(t, "alice", []string{omit})
		before := draftAssetSnapshot(t, w)
		d.tool(t, "edit_intake", args, "needs_input")
		if !maps.Equal(before, draftAssetSnapshot(t, w)) {
			t.Fatal("deleted or emitted a job without", omit)
		}
	}
	d := e.delegateIssues(t, "alice", nil)
	op := d.approved(t, "edit_intake", args)
	d.tool(t, "continue_operation", op, "ok")
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM file_assets WHERE deleted_at IS NOT NULL")) != 1 || len(queryIDs(t, w.pool, "SELECT id FROM intake_issues WHERE deleted_at IS NOT NULL")) != 1 {
		t.Fatal("host and file did not disappear together")
	}
}

func TestMCPIntakeSubmissionAndDisabledCounts(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	bobDefaultAssignee(t, w)
	args := map[string]any{"project": "WEB", "title": "posting", "request_key": "post"}
	without := e.delegateIssues(t, "alice", []string{"W.default"})
	without.tool(t, "submit_intake", args, "needs_input")
	admin := e.delegateIssues(t, "alice", nil)
	data := admin.tool(t, "submit_intake", args, "ok")
	admin.tool(t, "submit_intake", args, "ok")
	if rc := draftReceipt(t, data); rc["key"] != "WEB-1" || rc["intake_status"] != "pending" {
		t.Fatal("missing submission receipt", rc["key"], rc["intake_status"])
	}
	if admin.tool(t, "list_intake", nil, "ok")["pending"] != float64(1) {
		t.Fatal("submission missing")
	}
	w.send(t, "alice", "PATCH", "/api/v0/projects/"+w.web.String(), `{"intake_view":false}`, 200)
	if admin.tool(t, "list_intake", nil, "ok")["pending"] != float64(0) {
		t.Fatal("disabled project counted")
	}
	w.intakeOn(t)
	w.send(t, "alice", "POST", "/api/v0/projects/"+w.web.String()+"/archive", `{}`, 200)
	if admin.tool(t, "list_intake", nil, "ok")["pending"] != float64(0) {
		t.Fatal("archived project counted")
	}
}

func TestMCPIntakeGuestSubmission(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.submitted(t)
	member := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"])[0]
	w.send(t, "alice", "PATCH", "/api/v0/project-members/"+member.String(), `{"role":5}`, 200)
	w.send(t, "alice", "PATCH", "/api/v0/projects/"+w.web.String(), fmt.Sprintf(`{"default_assignee_id":%q}`, w.ids["alice"]), 200)
	guest := e.delegateIssues(t, "bob", nil, w.web)
	data := guest.tool(t, "submit_intake", map[string]any{"project": "WEB", "title": "guest feedback", "request_key": "guest"}, "ok")
	if rc := draftReceipt(t, data); rc["key"] != "WEB-2" || rc["intake_status"] != "pending" {
		t.Fatal("guest reference")
	}
	if guest.tool(t, "list_intake", nil, "ok")["pending"] != float64(1) {
		t.Fatal("other users pending count")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM issue_assignees WHERE project_id=$1 AND assignee_id=$2 AND deleted_at IS NULL", w.web, w.ids["alice"])) != 1 {
		t.Fatal("default assignee lost")
	}
	response := mcpToolRequest(t, guest.router, guest.token, "2026-07-28", "edit_intake", map[string]any{"action": "update", "issue": "WEB-2", "changes": map[string]any{"priority": "high"}})
	mcpResult(t, response, 400, -32602)
}

func TestMCPIntakeExplicitNobody(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	admin := e.delegateIssues(t, "alice", nil)
	args := map[string]any{"project": "WEB", "title": "feedback", "unassigned": false, "request_key": "contradiction"}
	admin.tool(t, "submit_intake", args, "needs_input")
	bobDefaultAssignee(t, w)
	args["unassigned"] = true
	admin.tool(t, "submit_intake", args, "needs_input")
	if len(queryIDs(t, w.pool, "SELECT id FROM intake_issues")) > 0 {
		t.Fatal("created a submission despite contradictory assignment")
	}
}

func TestMCPIntakeBriefProject(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.submitted(t)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Mobile", "OPS")
	w.send(t, "alice", "PATCH", "/api/v0/projects/"+ops.String(), `{"intake_view":true}`, 200)
	w.send(t, "alice", "POST", "/api/v0/projects/"+ops.String()+"/intake-issues", `{"name":"hidden elsewhere"}`, 201)
	admin := e.delegateIssues(t, "alice", nil)
	if admin.tool(t, "get_brief", map[string]any{"focus": "mine", "project": "WEB"}, "ok")["intake_pending"] != float64(1) {
		t.Fatal("project summary counted other projects")
	}
	if admin.tool(t, "get_brief", map[string]any{"focus": "mine"}, "ok")["intake_pending"] != float64(2) {
		t.Fatal("cross-project summary missing")
	}
}
