package bootstrap

import (
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"
)

func choiceContinuations(t *testing.T, out map[string]any, tool string) []map[string]any {
	t.Helper()
	if out["status"] != "needs_input" || out["written"] != false || out["next"] != nil {
		t.Fatal("premature decision", out["status"], out["code"])
	}
	data, _ := out["data"].(map[string]any)
	rows, _ := data["candidates"].([]any)
	if len(rows) != 2 || data["choice_expires_at"] == nil {
		t.Fatal("missing time-limited candidates", len(rows))
	}
	options := make([]map[string]any, 2)
	for _, row := range rows {
		item := row.(map[string]any)
		next, _ := item["next"].(map[string]any)
		args, _ := next["arguments"].(map[string]any)
		if next["tool"] != tool || len(args) != 1 || args["choice_ref"] == nil {
			t.Fatal("no isolated choice continuation")
		}
		index := 0
		if item["me"] == true {
			index = 1
		}
		if options[index] != nil {
			t.Fatal("expected the caller and one other candidate")
		}
		options[index] = args
	}
	return options
}

func TestMCPChoiceReference(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.newWorkItemIn(t, w.web, `{"name":"Choice","priority":"none"}`)
	listSeedSQL(t, w, "UPDATE users SET display_name='Twin', first_name='Twin' WHERE id IN ($1,$2)", w.ids["alice"], w.ids["bob"])
	d := e.delegateIssues(t, "alice", nil, w.web)
	other := e.delegateIssues(t, "alice", nil, w.web)
	const version = "2026-07-28"
	const secret = "private-message"
	const key = "private-request-key"
	input := map[string]any{
		"issue": "WEB-1", "request_key": key, "comment": secret,
		"changes": map[string]any{"assignees_add": []any{"Twin"}, "priority": "urgent"},
	}
	call := func(token, tool string, args map[string]any, status string) map[string]any {
		t.Helper()
		out, text, _ := mcpToolHTTP(t, e.router, token, version, tool, args)
		if out["status"] != status || strings.Contains(text, secret) || strings.Contains(text, key) {
			t.Fatal("unsafe choice result", out["status"], out["code"])
		}
		return out
	}
	start := func() []map[string]any {
		t.Helper()
		return choiceContinuations(t, call(d.token, "update_issue", input, "needs_input"), "update_issue")
	}
	observe := func(committed bool) {
		t.Helper()
		var changed bool
		var notes, assigned int
		err := w.pool.QueryRow(t.Context(), `SELECT i.priority='urgent',
			(SELECT count(*) FROM issue_comments c WHERE c.issue_id=i.id AND c.comment_html LIKE '%' || $2 || '%'),
			(SELECT count(*) FROM issue_assignees a WHERE a.issue_id=i.id AND a.deleted_at IS NULL)
			FROM issues i WHERE i.project_id=$1 AND i.sequence_id=1`, w.web, secret).Scan(&changed, &notes, &assigned)
		if err != nil || changed != committed || notes != assigned || committed && notes != 1 || !committed && notes != 0 {
			t.Fatal("unexpected native effects", changed, notes, assigned, err)
		}
	}
	options := start()
	observe(false)
	var clean bool
	err := w.pool.QueryRow(t.Context(), `SELECT count(*)=1 AND bool_and(position(convert_to($1,'UTF8') IN ciphertext)=0 AND position(convert_to($2,'UTF8') IN ciphertext)=0)
		AND NOT EXISTS(SELECT FROM mcp_operations) AND NOT EXISTS(SELECT FROM mcp_operation_keys)
		FROM mcp_choices`, secret, key).Scan(&clean)
	if err != nil || !clean {
		t.Fatal("pending input must be encrypted and reserve no key", err)
	}
	for _, bad := range []struct {
		token, tool string
		args        map[string]any
	}{
		{other.token, "update_issue", options[0]},
		{d.token, "create_issue", options[0]},
		{d.token, "update_issue", map[string]any{"choice_ref": options[0]["choice_ref"], "preview": true}},
		{d.token, "update_issue", map[string]any{"choice_ref": options[0]["choice_ref"].(string) + "x"}},
	} {
		mcpResult(t, mcpToolRequest(t, e.router, bad.token, version, bad.tool, bad.args), 400, -32602)
	}
	observe(false)
	out := call(d.token, "update_issue", options[0], "ok")
	if out["written"] != true {
		t.Fatal("missing effects")
	}
	observe(true)
	selected := queryIDs(t, w.pool, `SELECT assignee_id FROM issue_assignees WHERE deleted_at IS NULL`)
	if !slices.Equal(selected, []uuid.UUID{w.ids["bob"]}) {
		t.Fatal("selected the wrong person")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM mcp_choices")) != 0 {
		t.Fatal("consumed intent retained")
	}
	receipt := call(d.token, "get_operation", map[string]any{"tool": "update_issue", "request_key": key}, "ok")
	if receipt["written"] != false {
		t.Fatal("original request key did not reconcile")
	}
	for _, args := range options {
		mcpResult(t, mcpToolRequest(t, e.router, d.token, version, "update_issue", args), 400, -32602)
	}
	observe(true)
	input["preview"] = true
	options = start()
	preview := call(d.token, "update_issue", options[1], "previewed")
	previewData, _ := preview["data"].(map[string]any)
	steps, _ := previewData["changes"].([]any)
	if preview["written"] != false || preview["next"] != nil || len(steps) != 2 ||
		steps[0] != "W.update · WEB-1" || steps[1] != "D.add · WEB-1" {
		t.Fatal("preview must preserve the actions and target without becoming executable")
	}
	observe(true)
	options = start()
	e.clock.Advance(5 * time.Minute)
	mcpResult(t, mcpToolRequest(t, e.router, d.token, version, "update_issue", options[0]), 400, -32602)
	observe(true)
}

// A selected candidate cannot make a keyless create execute immediately
// or remove a batch approval, even though only one argument is submitted.
func TestMCPChoiceKeepsConfirmationAndApproval(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.newWorkItemIn(t, w.web, `{"name":"Before"}`)
	listSeedSQL(t, w, "UPDATE users SET display_name='Twin', first_name='Twin' WHERE id IN ($1,$2)", w.ids["alice"], w.ids["bob"])
	d := e.delegateIssues(t, "alice", nil, w.web)
	selectBob := func(tool string, args map[string]any) map[string]any {
		t.Helper()
		out, text, _ := mcpToolHTTP(t, e.router, d.token, "2025-11-25", tool, args)
		if strings.Contains(text, "private") {
			t.Fatal("intent disclosed in selection")
		}
		return choiceContinuations(t, out, tool)[0]
	}
	args := selectBob("create_issue", map[string]any{"project": "WEB", "title": "private title", "assignees": []any{"Twin"}})
	pending, _, _ := mcpToolHTTP(t, e.router, d.token, "2025-11-25", "create_issue", args)
	if pending["status"] != "prepared" || pending["written"] != false || len(queryIDs(t, w.pool, "SELECT id FROM issues")) != 1 {
		t.Fatal("keyless create bypassed confirmation", pending["status"], pending["code"])
	}
	next, _ := pending["next"].(map[string]any)
	resume, _ := next["arguments"].(map[string]any)
	if next["tool"] != "continue_operation" || resume["operation_ref"] == nil {
		t.Fatal("missing operation continuation")
	}
	for range 2 {
		d.tool(t, "continue_operation", resume, "ok")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE name='private title'")) != 1 {
		t.Fatal("lost or duplicated original title")
	}
	batch := selectBob("batch_update_issues", map[string]any{"issues": []any{"WEB-1", "WEB-2"}, "changes": map[string]any{"priority": "urgent", "assignees_add": []any{"Twin"}}, "request_key": "private-batch"})
	approved := d.approved(t, "batch_update_issues", batch)
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE priority='urgent'")) != 0 {
		t.Fatal("selection or approval executed the batch")
	}
	d.tool(t, "continue_operation", approved, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE priority='urgent'")) != 2 {
		t.Fatal("batch lost an original target")
	}
}
