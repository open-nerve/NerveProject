package bootstrap

import (
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func newAdminSetup() map[string]any {
	return map[string]any{"name": "Launch", "identifier": "DES", "visibility": "private", "setup": map[string]any{
		"timezone": "Asia/Shanghai",
		"states":   []any{map[string]any{"name": "Review", "group": "started", "description": "Peer check"}},
		"labels":   []any{map[string]any{"name": "Design", "color": "#123456"}},
		"issues":   []any{map[string]any{"title": "Proposal", "state": "Review", "labels": []any{"Design"}, "start": "2036-01-02", "due": "2036-01-05", "assignees": []any{"me"}}},
	}}
}

func TestMCPAdminProjectLeadRequiresConsent(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	for _, omit := range []string{"M.project_lead", "J.directory"} {
		d := e.delegateIssues(t, "alice", []string{omit})
		a, err := e.service.Access(t.Context(), d.token)
		if err != nil {
			t.Fatal(err)
		}
		q, err := e.composition.toolQuery(a)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, tool := range q.Catalog {
			for _, b := range tool.Branches {
				if b.Right == "J.create" {
					found = true
					if b.Input["lead"].Kind != "" {
						t.Fatal("unconsented project lead")
					}
				}
			}
		}
		if !found {
			t.Fatal("ordinary project creation not registered")
		}
		args := newAdminSetup()
		args["lead"] = q.Ref("project_lead", q.Workspace, e.world.ids["bob"])
		r := mcpToolRequest(t, d.router, d.token, "2026-07-28", "start_project", args)
		mcpResult(t, r, 400, -32602)
	}
	if len(queryIDs(t, e.world.pool, "SELECT id FROM projects WHERE identifier='DES'")) != 0 {
		t.Fatal("unapproved admin created")
	}
}

func TestMCPAdminProjectSetupRecovery(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	op := interruptProjectSetup(t, e, d, newAdminSetup())
	d.tool(t, "continue_operation", op, "ok")
	d.tool(t, "continue_operation", op, "ok")
	assertProjectSetup(t, d)
}

func interruptProjectSetup(t *testing.T, e *exchangeRig, d delegatedIssues, args map[string]any) map[string]any {
	t.Helper()
	op := d.approved(t, "start_project", args)
	a, err := e.service.Access(t.Context(), d.token)
	if err != nil {
		t.Fatal(err)
	}
	ctx := shared.WithActor(t.Context(), a.Actor())
	engine, err := e.composition.operationEngine(ctx, e.service, a)
	if err != nil {
		t.Fatal(err)
	}
	store := &receiptFailure{OperationStore: engine.Store}
	engine.Store = store
	q, err := e.composition.toolQuery(a)
	if err != nil {
		t.Fatal(err)
	}
	q.Tool, q.Args = "continue_operation", op
	q, _, ok := q.Bind()
	if !ok {
		t.Fatal("continuation missing")
	}
	out, err := engine.Run(e.service.CommandContext(ctx, a), q)
	if err != nil || out.Status != "partial" || !out.Written || !store.failed || out.Next == nil || out.Next.Tool != "continue_operation" {
		t.Fatal("timezone failure", err, out.Status, out.Code)
	}
	w := e.world
	projects := queryIDs(t, w.pool, "SELECT id FROM projects WHERE identifier='DES'")
	if len(projects) != 1 || len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE project_id=$1", projects[0])) != 0 {
		t.Fatal("setup did not stop after the first committed step")
	}
	return op
}

func projectLeadRef(t *testing.T, d delegatedIssues) any {
	t.Helper()
	listSeedSQL(t, d.world, "UPDATE users SET display_name='余晨' WHERE id=$1", d.world.ids["bob"])
	data := d.tool(t, "find_people", map[string]any{"purpose": "project_lead", "query": "余晨"}, "ok")
	rows, _ := data["candidates"].([]any)
	if len(rows) != 1 || data["project"] != nil {
		t.Fatal("expected one workspace candidate")
	}
	ref, _ := rows[0].(map[string]any)["ref"].(string)
	if ref == "" {
		t.Fatal("missing candidate reference")
	}
	return ref
}

func TestMCPAdminProjectSetupExpiryAndNewGrant(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	d.setLanguage(t, "zh-CN")
	args := newAdminSetup()
	args["lead"] = projectLeadRef(t, d)
	op := interruptProjectSetup(t, e, d, args)
	// The sensitive approval expires before the ordinary access token.
	e.clock.Advance(5 * time.Minute)
	for _, name := range []string{"get_operation", "continue_operation"} {
		a, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", name, op)
		data, _ := a["data"].(map[string]any)
		created, _ := data["created_project"].(map[string]any)
		left, _ := data["unconfirmed_steps"].([]any)
		summary, _ := a["summary"].(string)
		if a["written"] == true || a["status"] != "partial" || a["next"] != nil || len(left) != 4 ||
			created["identifier"] != "DES" || !strings.Contains(summary, "请勿重复建项") || !strings.Contains(summary, "重新授权") {
			t.Fatal("unsafe setup recovery", name, a["status"], a["code"], len(left))
		}
	}
	if r := e.post("revoke", url.Values{"client_id": {"public"}, "token": {d.token}}, ""); r.Code != http.StatusOK {
		t.Fatal("revocation failure")
	}
	if r := mcpToolRequest(t, d.router, d.token, "2026-07-28", "get_operation", op); r.Code != http.StatusUnauthorized {
		t.Fatal("revoked grant still readable")
	}
	replacement := e.delegateIssues(t, "alice", nil)
	for _, name := range []string{"get_operation", "continue_operation"} {
		data := replacement.tool(t, name, op, "failed")
		if data["created_project"] != nil || data["effects"] != nil {
			t.Fatal("operation replayed by another grant")
		}
	}
	w := e.world
	if len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE identifier='DES' AND timezone<>'Asia/Shanghai'")) != 1 ||
		len(queryIDs(t, w.pool, "SELECT id FROM issues")) != 0 {
		t.Fatal("already committed project recreated or setup silently completed")
	}
}

func TestMCPAdminProjectInitializationDrift(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	op := interruptProjectSetup(t, e, d, newAdminSetup())
	w := e.world
	listSeedSQL(t, w, "UPDATE projects SET timezone='Asia/Tokyo' WHERE identifier='DES'")
	data := d.tool(t, "continue_operation", op, "partial")
	if data["committed_steps"] != float64(1) || len(queryIDs(t, w.pool, "SELECT id FROM projects WHERE identifier='DES' AND timezone='Asia/Tokyo'")) != 1 ||
		len(queryIDs(t, w.pool, "SELECT id FROM issues")) != 0 {
		t.Fatal("resumed against an externally modified project")
	}
}

func TestMCPAdminProjectReceiptDoesNotRevealLaterChanges(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	op := d.approved(t, "start_project", map[string]any{"name": "Launch", "identifier": "DES", "visibility": "private"})
	if d.tool(t, "continue_operation", op, "ok")["created_project"] == nil {
		t.Fatal("missing initial locator")
	}
	w := e.world
	listSeedSQL(t, w, "UPDATE projects SET identifier='OTHER' WHERE identifier='DES'")
	if d.tool(t, "get_operation", op, "ok")["created_project"] != nil {
		t.Error("old operation exposed an unconsented new project key")
	}
	listSeedSQL(t, w, "UPDATE projects SET identifier='DES' WHERE identifier='OTHER'")
	listSeedSQL(t, w, `UPDATE project_members SET membership_epoch=membership_epoch+1 WHERE project_id=(SELECT id FROM projects WHERE identifier='DES') AND member_id=$1`, d.user)
	if d.tool(t, "get_operation", op, "ok")["created_project"] != nil {
		t.Error("a new membership inherited the old project locator")
	}
}

func assertProjectSetup(t *testing.T, d delegatedIssues) {
	t.Helper()
	w := d.world
	projects := queryIDs(t, w.pool, "SELECT id FROM projects WHERE identifier='DES' AND timezone='Asia/Shanghai'")
	if len(projects) != 1 || len(queryIDs(t, w.pool, "SELECT id FROM states WHERE project_id=$1 AND deleted_at IS NULL", projects[0])) != 7 {
		t.Fatal("unexpected project or state count")
	}
	if len(queryIDs(t, w.pool, `SELECT i.id FROM issues i JOIN states s ON s.id=i.state_id JOIN issue_labels il ON il.issue_id=i.id
	JOIN labels l ON l.id=il.label_id JOIN issue_assignees a ON a.issue_id=i.id
	WHERE i.project_id=$1 AND i.name='Proposal' AND s.name='Review' AND l.name='Design' AND a.assignee_id=$2 AND i.target_date='2036-01-05'`, projects[0], d.user)) != 1 {
		t.Fatal("setup did not use dictionary receipts")
	}
}

func TestMCPAdminProjectApprovalDrift(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	op := d.approved(t, "manage_workflow", map[string]any{"action": "create", "kind": "state", "project": "WEB", "name": "Peer", "group": "started"})
	if _, err := e.world.pool.Exec(t.Context(), "UPDATE projects SET identifier='WWW' WHERE id=$1", e.world.web); err != nil {
		t.Fatal(err)
	}
	d.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, e.world.pool, "SELECT id FROM states WHERE project_id=$1 AND name='Peer'", e.world.web)) != 0 {
		t.Fatal("stale key changed a dictionary")
	}
}
