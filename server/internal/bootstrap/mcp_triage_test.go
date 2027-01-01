package bootstrap

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func TestMCPTriageFollowupRecovery(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	id := w.submitted(t)
	accept := w.command("T.accept", id)
	accept.Area = "intake"
	follow := w.command("W.update", id)
	follow.Area, follow.Priority = "intake", "urgent"
	w.prepare(t, &accept)
	w.prepare(t, &follow)
	done := w.execute(t, accept, false)
	if !done.Changed || done.Events != 1 || done.Revision == "" {
		t.Fatal("acceptance facts")
	}
	w.reject(t, accept)
	follow.Revision = done.Revision
	w.execute(t, follow, true)
	if !w.execute(t, follow, false).Changed {
		t.Fatal("lost followup")
	}
	w.stale(t, follow)
	if got := queryIDs(t, w.pool, "SELECT id FROM issues WHERE id=$1 AND priority='urgent' AND state_id=$2", id, stateID(t, w.pool, w.web, "Backlog")); len(got) != 1 {
		t.Fatal("wrong final state")
	}
}

func TestMCPTriageNativeTransitions(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	id := w.submitted(t)
	decide := w.command("T.unsnooze", id)
	decide.Area = "intake"
	w.reject(t, decide)
	decide.Right = "T.snooze"
	w.reject(t, decide)
	decide.Text = time.Date(2035, 2, 1, 14, 0, 0, 0, time.UTC).UTC().Format(time.RFC3339)
	w.run(t, decide)
	decide.Right, decide.Text = "T.unsnooze", ""
	w.run(t, decide)
	// The API stores a still-future snooze. The native test clock runs later,
	// so the same instant has already passed for this attempted unsnooze.
	w.triage(t, "alice", id, snoozedTill(time.Now().Add(time.Hour)), 200)
	w.reject(t, decide)
	decide.Right = "T.duplicate"
	decide.Resource = uuid.NewV7()
	w.reject(t, decide)
	decide.Resource = w.newWorkItem(t)
	w.run(t, decide)
	decide.Right = "T.decline"
	w.reject(t, decide)
}

func TestMCPTriageAtomicConsent(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.submitted(t)
	const tool = "triage_intake"
	args := map[string]any{"issue": "WEB-1", "decision": "accept", "after_accept": map[string]any{"priority": "urgent"}}
	for _, omit := range []string{"W.update", "W.priority"} {
		narrow := e.delegateIssues(t, "alice", []string{omit})
		response := mcpToolRequest(t, narrow.router, narrow.token, "2026-07-28", tool, args)
		mcpResult(t, response, 400, -32602)
	}
	admin := e.delegateIssues(t, "alice", nil)
	op := admin.approved(t, tool, args)
	if len(queryIDs(t, w.pool, "SELECT id FROM intake_issues WHERE issue_id=$1 AND status='pending'", id)) != 1 {
		t.Fatal("approval or denied request changed intake")
	}
	admin.tool(t, "continue_operation", op, "ok")
	admin.tool(t, "continue_operation", op, "ok")
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE id=$1 AND state_id=$2 AND priority='urgent'", id, stateID(t, w.pool, w.web, "Backlog"))) != 1 {
		t.Fatal("accept or patch failed")
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM issue_activities WHERE issue_id=$1 AND field='intake'", id)) != 1 {
		t.Fatal("accept replay")
	}
}

func TestMCPTriageDefaultDriftAndHiddenTarget(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	id := w.submitted(t)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	w.newWorkItemIn(t, ops, `{"name":"hidden"}`)
	caller := e.delegateIssues(t, "alice", nil, w.web)
	const tool = "triage_intake"
	for _, other := range []string{"OPS-1", "OPS-2"} {
		caller.tool(t, tool, map[string]any{"issue": "WEB-1", "decision": "duplicate", "duplicate_of": other}, "failed")
	}
	op := caller.approved(t, tool, map[string]any{"issue": "WEB-1", "decision": "accept"})
	w.send(t, "alice", "POST", "/api/v0/states/"+w.done.String()+"/mark-default", "", 204)
	caller.tool(t, "continue_operation", op, "failed")
	if len(queryIDs(t, w.pool, "SELECT id FROM intake_issues WHERE issue_id=$1 AND status='pending'", id)) != 1 {
		t.Fatal("stale acceptance succeeded")
	}
}

func TestMCPTriageRevokedBetweenSteps(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "alice")
	id := w.submitted(t)
	accept, follow := w.command("T.accept", id), w.command("W.update", id)
	accept.Area, follow.Area, follow.Priority = "intake", "intake", "high"
	w.prepare(t, &accept)
	w.prepare(t, &follow)
	follow.Revision = w.execute(t, accept, false).Revision
	stopped := errors.New("delegation withdrawn")
	rechecks := 0
	_, err := w.port.Apply(w.ctx, follow, mcp.NativeHooks{
		Protect: func(ctx context.Context, impact mcp.NativeImpact) error { rechecks++; return stopped },
		Receipt: func(ctx context.Context, r mcp.NativeReceipt) error {
			t.Fatal("unauthorized second receipt")
			return nil
		},
	})
	if !errors.Is(err, stopped) || rechecks != 1 {
		t.Fatal("missing second grant check", err)
	}
	w.reject(t, accept)
	if len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE id=$1 AND state_id=$2 AND priority='none'", id, stateID(t, w.pool, w.web, "Backlog"))) != 1 ||
		len(queryIDs(t, w.pool, "SELECT id FROM issue_activities WHERE issue_id=$1 AND field='intake'", id)) != 1 {
		t.Fatal("authorization change lost first decision or changed priority")
	}
}

func TestMCPTriagePartialGuidance(t *testing.T) {
	t.Parallel()
	r := mcp.OperationRecord{Tool: "triage_intake", StepCount: 2, Receipts: []mcp.StepReceipt{{Code: "T.accept", Resources: []uuid.UUID{uuid.NewV7(), uuid.NewV7()}}}}
	for _, resume := range []bool{false, true} {
		a := mcp.Answer{Status: "partial", Data: map[string]any{"effects": []map[string]any{{"ref": "safe"}}}}
		if resume {
			a.Next = &mcp.Next{Tool: "continue_operation"}
		}
		if err := (composition{}).intakeProgress(t.Context(), mcp.Query{}, r, &a); err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(a.Summary, "已受理") || strings.Contains(a.Summary, "update_issue") == resume {
			t.Fatal("missing guidance for accepted submission", resume)
		}
	}
}
