package bootstrap

import (
	"net/http"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMCPAdminProjectLeadCreationVersusUpdate(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	q := memberQuery(t, d)
	args := map[string]any{"name": "Design", "identifier": "DSN", "visibility": "private", "lead": projectLeadRef(t, d)}
	change := map[string]any{"action": "update", "project": "WEB", "changes": map[string]any{"lead": q.Ref("assign", w.web, w.ids["bob"])}}
	op := d.approved(t, "manage_project", change)
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, `SELECT p.id FROM projects p JOIN project_members m ON m.project_id=p.id AND p.project_lead_id=m.member_id
	WHERE p.id=$1 AND m.member_id=$2 AND m.role=15`, w.web, w.ids["bob"])) != 1 {
		t.Fatal("lead change granted a role")
	}
	op, _, _, _ = d.approveAs(t, "start_project", args, "新增项目管理员")
	result := d.tool(t, "continue_operation", op, "ok")
	created, _ := result["created_project"].(map[string]any)
	if created["identifier"] != "DSN" || created["ref"] == nil {
		t.Fatal("missing project locator")
	}
	if len(queryIDs(t, w.pool, `SELECT m.id FROM projects p JOIN project_members m ON m.project_id=p.id WHERE p.identifier='DSN' AND m.role=20`)) != 2 {
		t.Fatal("missing created admin")
	}
	if _, ok := memberQuery(t, d).Project("DSN", "W.create"); ok {
		t.Fatal("new project permanently authorized")
	}
	d.tool(t, "create_issue", map[string]any{"project": "DSN", "title": "Unauthorized", "request_key": "out-of-plan"}, "failed")
}

func TestMCPAdminProjectChangedMembershipIsNotAnOldApproval(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	q := memberQuery(t, d)
	args := map[string]any{"action": "update", "project": "WEB", "changes": map[string]any{"lead": q.Ref("assign", w.web, w.ids["bob"])}}
	op := d.approved(t, "manage_project", args)
	w.send(t, "bob", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/leave", "", http.StatusNoContent)
	w.makeMember(t, "bob", w.web, shared.RoleMember)
	d.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND project_lead_id IS NULL", w.web)) != 1 {
		t.Fatal("old membership reused")
	}
}

func TestMCPAdminProjectDeletionWithoutAssets(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", []string{"F.delete", "X.file"})
	d.setLanguage(t, "zh-CN")
	op, _, _, _ := d.approveAs(t, "manage_project", map[string]any{"action": "delete", "project": "WEB"}, "清理 0 份文件")
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND deleted_at IS NOT NULL", w.web)) != 1 {
		t.Fatal("project with no files was not deleted")
	}
}

func TestMCPAdminProjectStateRefusals(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	q := memberQuery(t, d)
	create := map[string]any{"action": "create", "kind": "state", "project": "WEB", "name": "Peer", "group": "started", "description": "Verify"}
	op, _, _, _ := d.approveAs(t, "manage_workflow", create, "#F59E0B", "Verify")
	d.tool(t, "continue_operation", op, "ok")
	id := stateID(t, w.pool, w.web, "Peer")
	w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/issues", `{"name":"Archive","state_id":"`+id.String()+`"}`, http.StatusCreated)
	if _, err := w.pool.Exec(t.Context(), "UPDATE issues SET archived_at=now() WHERE state_id=$1", id); err != nil {
		t.Fatal(err)
	}
	for _, state := range []uuid.UUID{id, w.todo, stateID(t, w.pool, w.web, "Backlog")} {
		d.tool(t, "manage_workflow", map[string]any{"project": "WEB", "kind": "state", "action": "delete", "ref": q.Ref("state", w.web, state)}, "needs_input")
		if len(queryIDs(t, w.pool, "SELECT id FROM states WHERE id=$1 AND deleted_at IS NULL", state)) != 1 {
			t.Fatal("protected state deleted")
		}
	}
	delete(create, "group")
	answer := d.tool(t, "manage_workflow", create, "needs_input")
	groups, _ := answer["groups"].([]any)
	if len(groups) != 5 {
		t.Fatal("missing explicit choices")
	}
}

func TestMCPAdminProjectLabelImpact(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	q := memberQuery(t, d)
	ref := q.Ref("label", w.web, w.bug)
	args := map[string]any{"project": "WEB", "kind": "label", "action": "create", "parent": ref, "name": "UI"}
	d.tool(t, "continue_operation", d.approved(t, "manage_workflow", args), "ok")
	child := queryIDs(t, w.pool, "SELECT id FROM labels WHERE parent_id=$1 AND name='UI'", w.bug)
	if len(child) != 1 {
		t.Fatal("missing child")
	}
	web := "/api/v0/projects/" + w.web.String() + "/issues"
	w.send(t, "bob", http.MethodPost, web, `{"name":"A","label_ids":`+idArray(w.bug)+`}`, http.StatusCreated)
	remove := map[string]any{"action": "delete", "kind": "label", "project": "WEB", "ref": ref}
	op, _, _, _ := d.approveAs(t, "manage_workflow", remove, "共 2 项", "解除 1 个挂接")
	w.send(t, "bob", http.MethodPost, web, `{"name":"B","label_ids":`+idArray(child...)+`}`, http.StatusCreated)
	d.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM issue_labels WHERE project_id=$1 AND deleted_at IS NULL", w.web)) != 2 {
		t.Fatal("partial label cascade")
	}
	op, _, _, _ = d.approveAs(t, "manage_workflow", remove, "解除 2 个挂接")
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM labels WHERE project_id=$1 AND deleted_at IS NULL", w.web)) != 0 ||
		len(queryIDs(t, w.pool, "SELECT id FROM issue_labels WHERE project_id=$1 AND deleted_at IS NULL", w.web)) != 0 {
		t.Fatal("incomplete label cascade")
	}
}

func TestMCPAdminProjectFileCascade(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/issues", `{"name":"A"}`, http.StatusCreated)
	id := queryIDs(t, w.pool, "SELECT id FROM issues WHERE project_id=$1", w.web)[0]
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	remove := map[string]any{"action": "delete", "project": "WEB"}
	op := d.approved(t, "manage_project", remove)
	prepareAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", id), "pending.txt", "text/plain", 1)
	d.tool(t, "continue_operation", op, "failed")
	for _, omit := range []string{"F.delete", "X.file"} {
		limited := e.delegateIssues(t, "alice", []string{omit})
		limited.tool(t, "manage_project", remove, "needs_input")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND deleted_at IS NULL", w.web)) != 1 {
		t.Fatal("deleted despite file drift")
	}
	var cleanup int
	if err := w.pool.QueryRow(t.Context(), "SELECT count(*) FROM river_job WHERE kind='asset.delete_scope' AND args->>'id'=$1", w.web.String()).Scan(&cleanup); err != nil || cleanup != 0 {
		t.Fatal("rejected deletion enqueued cleanup", err)
	}
	op, _, _, _ = d.approveAs(t, "manage_project", remove, "清理 1 份文件")
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND deleted_at IS NOT NULL", w.web)) != 1 {
		t.Fatal("project deletion not committed")
	}
	waitAssetScopeDeletion(t, w.pool, "project", w.web)
}

func TestMCPAdminProjectJoinRequiresNewGrant(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "walt", nil)
	for _, right := range []string{"W.create", "J.update", "J.delete_workflow", "R.issue"} {
		if _, ok := memberQuery(t, d).Project("WEB", right); ok {
			t.Fatal("unjoined account can operate", right)
		}
	}
	args := map[string]any{"action": "join", "project": "WEB"}
	op := d.approved(t, "manage_project", args)
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2 AND is_active", w.web, w.ids["walt"])) != 1 {
		t.Fatal("missing membership")
	}
	if _, ok := memberQuery(t, d).Project("WEB", "R.issue"); ok {
		t.Fatal("previous grant expanded")
	}
	fresh := e.delegateIssues(t, "walt", nil)
	if _, ok := memberQuery(t, fresh).Project("WEB", "R.issue"); !ok {
		t.Fatal("fresh grant missing")
	}
	leave := fresh.approved(t, "manage_project", map[string]any{"action": "leave", "project": "WEB"})
	fresh.tool(t, "continue_operation", leave, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2 AND NOT is_active AND membership_epoch>1", w.web, w.ids["walt"])) != 1 {
		t.Fatal("membership epoch not ended")
	}
}

func TestMCPAdminProjectArchiveAndRestore(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	archive := d.approved(t, "manage_project", map[string]any{"action": "archive", "project": "WEB"})
	write := d.approved(t, "manage_workflow", map[string]any{"action": "create", "project": "WEB", "kind": "label", "name": "No writes"})
	state := d.approved(t, "manage_workflow", map[string]any{"action": "create", "project": "WEB", "kind": "state", "group": "started", "name": "No writes"})
	d.tool(t, "continue_operation", archive, "ok")
	w := e.world
	var before int64
	if err := w.pool.QueryRow(t.Context(), "SELECT (extract(epoch from archived_at)*1000000)::bigint FROM projects WHERE id=$1", w.web).Scan(&before); err != nil {
		t.Fatal("archive", err)
	}
	d.tool(t, "continue_operation", archive, "ok")
	d.tool(t, "continue_operation", write, "failed")
	d.tool(t, "continue_operation", state, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM states WHERE project_id=$1 AND name='No writes'", w.web)) != 0 {
		t.Fatal("changed archived state")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM labels WHERE project_id=$1 AND name='No writes'", w.web)) != 0 {
		t.Fatal("changed archived label")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND (extract(epoch from archived_at)*1000000)::bigint=$2", w.web, before)) != 1 {
		t.Fatal("duplicate archive")
	}
	recovery := e.delegateIssues(t, "alice", nil)
	op := recovery.approved(t, "manage_project", map[string]any{"action": "unarchive", "project": "WEB"})
	recovery.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE id=$1 AND archived_at IS NULL", w.web)) != 1 {
		t.Fatal("project still archived")
	}
}

func TestMCPAdminProjectCannotReadUnapprovedImpacts(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", []string{"R.issue"})
	q := memberQuery(t, d)
	for _, tool := range q.Catalog {
		for _, branch := range tool.Branches {
			if branch.Right == "J.delete_workflow" || branch.Right == "J.delete" {
				t.Fatal("cascade surfaced without issue read")
			}
		}
	}
	args := map[string]any{"action": "delete", "kind": "label", "project": "WEB", "ref": q.Ref("label", e.world.web, e.world.bug)}
	mcpResult(t, mcpToolRequest(t, d.router, d.token, "2026-07-28", "manage_workflow", args), 400, -32602)
	if len(queryIDs(t, e.world.pool, "SELECT id FROM mcp_operations")) != 0 {
		t.Fatal("hidden effects stored in an operation")
	}
}

func TestMCPAdminProjectLeadLosesEligibility(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	args := newAdminSetup()
	args["lead"] = projectLeadRef(t, d)
	op := d.approved(t, "start_project", args)
	listSeedSQL(t, w, "UPDATE workspace_members SET role=$1 WHERE workspace_id=$2 AND member_id=$3", shared.RoleGuest, w.acme, w.ids["bob"])
	d.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE identifier='DES'")) != 0 {
		t.Fatal("ineligible lead granted administration")
	}
}

func TestMCPAdminProjectEmptyWorkspace(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	var empty struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Empty","slug":"empty"}`, http.StatusCreated), &empty)
	d := delegatedIssues{e, w.ids["alice"], e.issuedToken(t, w.ids["alice"], empty.ID, "nerve.delegate", false)}
	args := map[string]any{"name": "Launch", "identifier": "DES", "visibility": "public", "setup": map[string]any{"timezone": "Asia/Shanghai", "issues": []any{map[string]any{"title": "Proposal"}}}}
	op := d.approved(t, "start_project", args)
	data := d.tool(t, "continue_operation", op, "ok")
	if data["committed_steps"] != float64(3) {
		t.Fatal("missing setup receipts")
	}
	d.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, `SELECT i.id FROM issues i JOIN projects p ON p.id=i.project_id JOIN issue_subscribers s ON s.issue_id=i.id
		WHERE p.workspace_id=$1 AND p.identifier='DES' AND i.name='Proposal' AND p.timezone='Asia/Shanghai' AND s.subscriber_id=$2`, empty.ID, d.user)) != 1 {
		t.Fatal("setup incomplete in a fresh workspace")
	}
}

func TestMCPAdminProjectDuplicateAndOversize(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	for _, tc := range []struct{ name, key string }{{"Web", "CC"}, {"Other", "WEB"}} {
		d.tool(t, "start_project", map[string]any{"name": tc.name, "identifier": tc.key, "visibility": "private"}, "needs_input")
	}
	args := newAdminSetup()
	var issues []any
	for range 20 {
		issues = append(issues, map[string]any{"title": "Task"})
	}
	args["setup"] = map[string]any{"issues": issues}
	r := mcpToolRequest(t, d.router, d.token, "2026-07-28", "start_project", args)
	mcpResult(t, r, 400, -32602)
	if len(queryIDs(t, e.world.pool, "SELECT id FROM mcp_operations")) != 0 {
		t.Fatal("invalid plan stored")
	}
}

func TestMCPAdminProjectWorkflowEditAndDefault(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	q := memberQuery(t, d)
	run := func(args map[string]any) {
		t.Helper()
		args["project"] = "WEB"
		op := d.approved(t, "manage_workflow", args)
		d.tool(t, "continue_operation", op, "ok")
	}
	run(map[string]any{"kind": "label", "action": "update", "ref": q.Ref("label", w.web, w.bug), "name": "Defect"})
	run(map[string]any{"kind": "state", "action": "update", "ref": q.Ref("state", w.web, w.todo), "description": "Next work"})
	run(map[string]any{"kind": "state", "action": "set_default", "ref": q.Ref("state", w.web, w.todo)})
	if len(queryIDs(t, w.pool, `SELECT id FROM states WHERE id=$1 AND "default" AND description='Next work'`, w.todo)) != 1 ||
		len(queryIDs(t, w.pool, "SELECT id FROM labels WHERE id=$1 AND name='Defect'", w.bug)) != 1 {
		t.Fatal("workflow settings not applied")
	}
}
