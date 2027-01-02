package bootstrap

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func memberQuery(t *testing.T, d delegatedIssues) mcp.Query {
	t.Helper()
	acc, err := d.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal("delegation")
	}
	q, err := d.composition.toolQuery(acc)
	if err != nil {
		t.Fatal(err)
	}
	return q
}

func memberArgs(t *testing.T, d delegatedIssues, target, person, action, role, key string) planArgs {
	t.Helper()
	q, w := memberQuery(t, d), d.world
	var id, p uuid.UUID
	kind := "existing_member"
	if target == "workspace" {
		id = queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids[person])[0]
	} else {
		p = w.web
		if action == "add" {
			kind, id = "add_to_project", w.ids[person]
		} else {
			id = queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", p, w.ids[person])[0]
		}
	}
	args := planArgs{"target": target, "person": q.Ref(kind, p, id), "action": action, "request_key": key}
	if role != "" {
		args["role"] = role
	}
	return args
}

func committedMember(t *testing.T, d delegatedIssues, target, person, action, role, key string) {
	t.Helper()
	op := d.approved(t, "manage_members", memberArgs(t, d, target, person, action, role, key))
	result := d.tool(t, "continue_operation", op, "ok")
	if result["affected"] == nil {
		t.Fatal("missing committed count")
	}
	d.tool(t, "continue_operation", op, "ok")
}

func expectAdminRole(t *testing.T, w issueWorld, project uuid.UUID, name string, role shared.Role, active bool, epoch int) {
	t.Helper()
	var r shared.Role
	var a bool
	var e int
	sql := "SELECT role,is_active,membership_epoch FROM project_members WHERE project_id=$1 AND member_id=$2"
	if project == uuid.Nil() {
		sql = "SELECT role,is_active,membership_epoch FROM workspace_members WHERE workspace_id=$1 AND member_id=$2"
		project = w.acme
	}
	if err := w.pool.QueryRow(t.Context(), sql, project, w.ids[name]).Scan(&r, &a, &e); err != nil || r != role || a != active || e != epoch {
		t.Fatal("unexpected membership", r, a, e, err)
	}
}

func refuseMember(t *testing.T, d delegatedIssues, args planArgs) {
	t.Helper()
	w := mcpToolRequest(t, d.router, d.token, "2026-07-28", "manage_members", args)
	if w.Code == 400 {
		mcpResult(t, w, 400, -32602)
		return
	}
	a, _ := mcpResult(t, w, 200, 0).Result["structuredContent"].(map[string]any)
	if a == nil {
		t.Fatal("missing refusal")
	}
	if a["written"] == true || a["status"] == "approval_required" || a["status"] == "ok" || a["status"] == "previewed" {
		t.Fatal("accepted unsafe member change")
	}
}

func TestMCPAdminMemberRestoration(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.makeMember(t, "walt", w.web, shared.RoleAdmin)
	d := e.delegateIssues(t, "walt", nil)
	admin := e.delegateIssues(t, "alice", nil)
	old := e.delegateIssues(t, "bob", nil)
	refuseMember(t, d, memberArgs(t, d, "WEB", "bob", "set_role", "admin", "direct"))
	refuseMember(t, d, memberArgs(t, d, "WEB", "walt", "set_role", "member", "self"))
	refuseMember(t, d, memberArgs(t, d, "WEB", "walt", "remove", "", "self"))
	committedMember(t, d, "WEB", "bob", "remove", "", "end")
	expectAdminRole(t, w, w.web, "bob", shared.RoleMember, false, 2)
	second := e.delegateIssues(t, "walt", nil)
	for _, conn := range []delegatedIssues{d, second} {
		for _, key := range []string{"restore", "another-key"} {
			refuseMember(t, conn, memberArgs(t, conn, "WEB", "bob", "add", "admin", key))
		}
	}
	limited := e.delegateIssues(t, "alice", []string{"M.set_role"})
	refuseMember(t, limited, memberArgs(t, limited, "WEB", "bob", "add", "admin", "no-role"))
	committedMember(t, limited, "WEB", "bob", "add", "member", "restore")
	expectAdminRole(t, w, w.web, "bob", shared.RoleMember, true, 2)
	if a, err := e.service.Access(t.Context(), old.token); err == nil && len(a.Active.Projects) != 0 {
		t.Fatal("old authority revived")
	}
	committedMember(t, admin, "WEB", "bob", "remove", "", "other-remover")
	refuseMember(t, second, memberArgs(t, second, "WEB", "bob", "add", "admin", "changed-remover"))
	committedMember(t, admin, "WEB", "bob", "add", "admin", "real-promotion")
	expectAdminRole(t, w, w.web, "bob", shared.RoleAdmin, true, 3)
}

func TestMCPAdminMemberCascade(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	side := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Second", "SIDE")
	w.makeMember(t, "bob", side, shared.RoleMember)
	id := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE member_id=$1 AND project_id=$2", w.ids["bob"], side)[0]
	w.send(t, "alice", "DELETE", "/api/v0/project-members/"+id.String(), "", 204)
	admin := e.delegateIssues(t, "alice", nil)
	admin.setLanguage(t, "zh-CN")
	narrow := e.delegateIssues(t, "alice", nil, w.web)
	refuseMember(t, narrow, memberArgs(t, narrow, "workspace", "bob", "set_role", "guest", "narrow"))
	args := memberArgs(t, admin, "workspace", "bob", "set_role", "guest", "downgrade")
	op, _, _, _ := admin.approveAs(t, "manage_members", args, "WEB", "SIDE", "已结束")
	result := admin.tool(t, "continue_operation", op, "ok")
	if result["affected"] != float64(3) {
		t.Fatal("missing cascade count")
	}
	expectAdminRole(t, w, uuid.Nil(), "bob", shared.RoleGuest, true, 1)
	expectAdminRole(t, w, w.web, "bob", shared.RoleGuest, true, 1)
	expectAdminRole(t, w, side, "bob", shared.RoleGuest, false, 2)
	committedMember(t, admin, "workspace", "bob", "remove", "", "end-all")
	expectAdminRole(t, w, uuid.Nil(), "bob", shared.RoleGuest, false, 2)
	expectAdminRole(t, w, w.web, "bob", shared.RoleGuest, false, 2)
}

func inviteInput(key string, addresses ...string) planArgs {
	return planArgs{"action": "create", "role": "member", "addresses": addresses, "request_key": key}
}
func noInviteSecrets(t *testing.T, result any) {
	t.Helper()
	raw, _ := json.Marshal(result)
	for _, marker := range []string{"nrv_inv_", "/workspace-invitations", "@", "PRIVATE-ADDRESS", "private-address"} {
		if strings.Contains(string(raw), marker) {
			t.Fatal("invitation private data escaped")
		}
	}
}
func TestMCPAdminMemberInvites(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	w := e.world
	assertCount := func(n int) {
		if ids := queryIDs(t, w.pool, "SELECT id FROM workspace_member_invites WHERE workspace_id=$1", w.acme); len(ids) != n {
			t.Fatal("invitation write count", len(ids))
		}
	}
	args := inviteInput("batch", "Z-private-address@example.test", "a-private-address@example.test")
	preview := inviteInput("preview", "Z-private-address@example.test")
	preview["preview"] = true
	noInviteSecrets(t, d.tool(t, "manage_invitations", preview, "previewed"))
	bad, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", "manage_invitations", inviteInput("overlap", "other@example.test", "bob@example.com"))
	if bad["status"] == "approval_required" || bad["written"] == true {
		t.Fatal("accepted active member in batch")
	}
	noInviteSecrets(t, bad)
	op, ctx, id, proof := d.approveAs(t, "manage_invitations", args)
	d.tool(t, "continue_operation", op, "pending")
	assertCount(0)
	if _, err := d.service.HandoffApproval(context.Background(), id, proof, identity.HandoffInput{}); err == nil {
		t.Fatal("unauthenticated handoff")
	}
	result, err := d.service.HandoffApproval(ctx, id, proof, identity.HandoffInput{})
	if err != nil || result.Status != "invites_created" || len(result.Invitations) != 2 || result.Invitations[0].Email != "z-private-address@example.test" || result.Invitations[1].Email != "a-private-address@example.test" || result.Invitations[0].Token == "" {
		t.Fatal("handoff failed or not in request order", err)
	}
	if _, err := d.service.HandoffApproval(ctx, id, proof, identity.HandoffInput{}); err == nil {
		t.Fatal("replayed handoff")
	}
	assertCount(2)
	noInviteSecrets(t, d.tool(t, "get_operation", op, "ok"))
	noInviteSecrets(t, d.tool(t, "manage_invitations", args, "ok"))
	rows := d.tool(t, "manage_invitations", planArgs{"action": "list"}, "ok")
	noInviteSecrets(t, rows)
	items, _ := rows["items"].([]any)
	if len(items) != 2 {
		t.Fatal("expected two invitations")
	}
	ref := items[0].(planArgs)["invitation_ref"]
	update := planArgs{"action": "set_role", "invitation_ref": ref, "role": "guest", "request_key": "role"}
	op = d.approved(t, "manage_invitations", update)
	noInviteSecrets(t, d.tool(t, "continue_operation", op, "ok"))
	revoke := planArgs{"action": "revoke", "invitation_ref": ref, "request_key": "revoke"}
	op = d.approved(t, "manage_invitations", revoke)
	noInviteSecrets(t, d.tool(t, "continue_operation", op, "ok"))
	assertCount(2)
}

func TestMCPAdminMemberFreshAndChanged(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	admin := e.delegateIssues(t, "alice", nil)
	limited := e.delegateIssues(t, "alice", []string{"M.set_role"})
	noDirectory := e.delegateIssues(t, "alice", []string{"M.directory"})
	refuseMember(t, noDirectory, memberArgs(t, noDirectory, "WEB", "walt", "add", "member", "directory"))
	refuseMember(t, admin, memberArgs(t, admin, "WEB", "bob", "add", "member", "active"))
	wrong := memberArgs(t, admin, "WEB", "bob", "add", "member", "purpose")
	wrong["person"] = memberArgs(t, admin, "workspace", "bob", "remove", "", "")["person"]
	refuseMember(t, admin, wrong)
	committedMember(t, limited, "WEB", "walt", "add", "member", "new")
	expectAdminRole(t, w, w.web, "walt", shared.RoleMember, true, 1)
	changed := admin.approved(t, "manage_members", memberArgs(t, admin, "WEB", "walt", "set_role", "guest", "pending-role"))
	committedMember(t, admin, "WEB", "walt", "remove", "", "removed")
	admin.tool(t, "continue_operation", changed, "failed")
	first := limited.approved(t, "manage_members", memberArgs(t, limited, "WEB", "walt", "add", "member", "pending-first"))
	second := admin.approved(t, "manage_members", memberArgs(t, admin, "WEB", "walt", "add", "admin", "pending-second"))
	w.makeMember(t, "walt", w.web, shared.RoleGuest)
	id := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["walt"])[0]
	w.send(t, "alice", "DELETE", "/api/v0/project-members/"+id.String(), "", 204)
	limited.tool(t, "continue_operation", first, "failed")
	admin.tool(t, "continue_operation", second, "failed")
	expectAdminRole(t, w, w.web, "walt", shared.RoleGuest, false, 3)
	committedMember(t, admin, "workspace", "walt", "set_role", "guest", "guest")
	refuseMember(t, admin, memberArgs(t, admin, "WEB", "walt", "add", "member", "guest-promotion"))
	committedMember(t, admin, "WEB", "walt", "add", "guest", "guest-restore")
	expectAdminRole(t, w, w.web, "walt", shared.RoleGuest, true, 3)
}

func TestMCPAdminMemberInvitationDrift(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	const tool = "manage_invitations"
	_, ctx, id, proof := d.approveAs(t, tool, inviteInput("two", "a-first@example.test", "a-second@example.test"))
	result, err := d.service.HandoffApproval(ctx, id, proof, identity.HandoffInput{})
	if err != nil || len(result.Invitations) != 2 {
		t.Fatal("create and claim", err)
	}
	var receipts int
	err = d.world.pool.QueryRow(ctx, `SELECT count(*) FROM mcp_operation_steps s JOIN workspace_member_invites i ON i.id=ANY(s.target_ids) AND s.xmin=i.xmin
 WHERE s.operation_id=$1 AND 'invitations_created'=ANY(s.fields) AND 'invitation_claim_accepted'=ANY(s.fields)
 AND EXISTS (SELECT 1 FROM mcp_operation_events e WHERE e.operation_id=s.operation_id AND e.claim_accepted AND e.xmin=s.xmin)`, id).Scan(&receipts)
	if err != nil || receipts != 2 {
		t.Fatal("creation and claim did not share one transaction", err)
	}
	inv := result.Invitations[0]
	ref := memberQuery(t, d).Ref("invitation", uuid.Nil(), inv.ID)
	args := planArgs{"action": "set_role", "invitation_ref": ref, "role": "guest", "request_key": "change"}
	op, approvalCtx, opID, _ := d.approveAs(t, tool, args)
	reviews, err := d.composition.operationReviews()
	if err != nil {
		t.Fatal(err)
	}
	pending, err := reviews.store.Owned(approvalCtx, d.user, opID, false)
	if err != nil {
		t.Fatal(err)
	}
	view, err := (mcp.Contracts{}).OperationSummary(pending, reviews.box)
	if err != nil || len(view) == 0 || !strings.Contains(strings.Join(view, " "), inv.Email) {
		t.Error("ambiguous approval lacks the exact recipient")
	}
	if _, err := d.world.pool.Exec(ctx, "UPDATE workspace_member_invites SET responded_at=now() WHERE id=$1", inv.ID); err != nil {
		t.Fatal(err)
	}
	noInviteSecrets(t, d.tool(t, "continue_operation", op, "failed"))
	args["request_key"] = "fresh"
	noInviteSecrets(t, d.tool(t, tool, args, "failed"))
	var role int
	if err := d.world.pool.QueryRow(ctx, "SELECT role FROM workspace_member_invites WHERE id=$1", inv.ID).Scan(&role); err != nil || role != 15 {
		t.Fatal("edited declined invitation")
	}
	revoke := d.approved(t, tool, planArgs{"action": "revoke", "invitation_ref": ref, "request_key": "revoke"})
	noInviteSecrets(t, d.tool(t, "continue_operation", revoke, "ok"))
}
