package bootstrap

import (
	"testing"
	"time"
	"uuid"
)

func TestMCPCalledIntakeTransitions(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.intakeOn(t)
	first := w.submit(t, "bob", `{"name":"feedback"}`).ID
	second := w.submit(t, "bob", `{"name":"duplicate"}`).ID
	target := w.newWorkItem(t)
	deadline := time.Now().UTC().Truncate(time.Second).Add(24 * time.Hour)
	const tool = "triage_intake"
	narrow := e.delegateIssues(t, "alice", []string{"T.duplicate"})
	admin := e.delegateIssues(t, "alice", nil)
	check := func(id uuid.UUID, want answeredIntake, events int) {
		t.Helper()
		var matches bool
		if err := w.pool.QueryRow(t.Context(), `SELECT status=$2 AND snoozed_till IS NOT DISTINCT FROM $3::timestamptz
			AND duplicate_to_id IS NOT DISTINCT FROM $4::uuid FROM intake_issues WHERE issue_id=$1 AND deleted_at IS NULL`,
			id, want.Status, want.SnoozedTill, want.DuplicateToID).Scan(&matches); err != nil || !matches {
			t.Fatalf("intake transition to %s: state, deadline or target mismatch (%v)", want.Status, err)
		}
		if len(queryIDs(t, w.pool, `SELECT id FROM issue_activities WHERE issue_id=$1 AND field='intake'`, id)) != events {
			t.Fatal("unexpected intake events for", want.Status)
		}
	}
	snooze := map[string]any{"issue": "WEB-1", "decision": "snooze", "until": deadline.In(time.FixedZone("local", 8*3600)).Format(time.RFC3339), "request_key": "defer"}
	resume := map[string]any{"issue": "WEB-1", "decision": "unsnooze", "request_key": "resume"}
	decline := map[string]any{"issue": "WEB-1", "decision": "decline", "request_key": "decline"}
	duplicate := map[string]any{"issue": "WEB-2", "decision": "duplicate", "duplicate_of": "WEB-3", "request_key": "link"}
	pending := answeredIntake{Status: "pending"}
	mcpResult(t, mcpToolRequest(t, narrow.router, narrow.token, "2026-07-28", tool, duplicate), 400, -32602)
	check(second, pending, 0)
	check(first, pending, 0)
	apply := func(method string, args map[string]any, id uuid.UUID, right string, want answeredIntake, n int) {
		t.Helper()
		data := admin.tool(t, method, args, "ok")
		rc := draftReceipt(t, data)
		if rc["action"] != right || rc["intake_status"] != want.Status {
			t.Fatal("wrong triage receipt", right)
		}
		admin.tool(t, method, args, "ok")
		check(id, want, n)
		if len(queryIDs(t, w.pool, `SELECT s.operation_id FROM mcp_operation_steps s JOIN mcp_operation_events e
			ON e.operation_id=s.operation_id AND e.step=s.step+1 WHERE s.code=$1 AND s.status='ok'
			AND s.committed_at IS NOT NULL AND e.kind='step' AND e.event='ok' AND e.xmin=s.xmin`, right)) != 1 {
			t.Fatal("missing or duplicate committed audit and receipt", right)
		}
	}
	apply(tool, snooze, first, "T.snooze", answeredIntake{Status: "snoozed", SnoozedTill: &deadline}, 1)
	apply(tool, resume, first, "T.unsnooze", pending, 2)
	refusal := admin.approved(t, tool, decline)
	link := admin.approved(t, tool, duplicate)
	check(first, pending, 2)
	check(second, pending, 0)
	apply("continue_operation", refusal, first, "T.decline", answeredIntake{Status: "declined"}, 3)
	apply("continue_operation", link, second, "T.duplicate", answeredIntake{Status: "duplicate", DuplicateToID: &target}, 1)
}
