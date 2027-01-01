package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The native module starts its real transaction and takes its business
// locks. Interleave a second request either side of the delegated guard,
// then inspect the receipt before returning to the transaction.
type interleavedDelete struct {
	mcp.NativePort
	before    func()
	protected func(context.Context)
	after     func(context.Context, mcp.NativeReceipt) error
	lost      bool
	calls     int
	guarded   bool
	attempted bool
	saved     bool
}

func (p *interleavedDelete) Apply(ctx context.Context, step mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	p.calls++
	original := h
	h.Protect = func(ctx context.Context, facts mcp.NativeImpact) error {
		p.before()
		p.guarded = true
		if err := original.Protect(ctx, facts); err != nil {
			return err
		}
		p.protected(ctx)
		return nil
	}
	h.Receipt = func(ctx context.Context, result mcp.NativeReceipt) error {
		p.attempted = true
		if err := original.Receipt(ctx, result); err != nil {
			return err
		}
		p.saved = true
		return p.after(ctx, result)
	}
	out, err := p.NativePort.Apply(ctx, step, h)
	if err == nil && p.lost {
		return mcp.NativeReceipt{}, errors.New("test: reply unavailable after commit")
	}
	return out, err
}

func atomicDeleteComposition(t *testing.T, e *exchangeRig) composition {
	t.Helper()
	c := composedOn(e.world.pool, e.cfg)
	c.businessClock.Base = e.clock
	var err error
	if c.keys, err = identity.LoadKeys(nil, c.logger); err != nil {
		t.Fatal(err)
	}
	if _, err = e.world.pool.Exec(t.Context(), "CREATE TABLE mcp_delete_events (issue_id uuid NOT NULL)"); err != nil {
		t.Fatal(err)
	}
	probe := shared.EventSubscriber{Name: "same transaction deletion", Types: []string{"issue.deleted"}, Handle: func(ctx context.Context, event shared.Event) error {
		tx, ok := postgres.Tx(ctx)
		if !ok {
			return errors.New("test: event outside transaction")
		}
		_, err := tx.Exec(ctx, "INSERT INTO mcp_delete_events VALUES($1)", event.Entity.ID)
		return err
	}}
	c.events, err = newDispatcher(eventTypes(), append(slices.Clone(c.events.subscribers), probe))
	if err != nil {
		t.Fatal(err)
	}
	c.live.issue = issue.New(c.issueDeps())
	c.live.project = project.New(c.projectDeps())
	c.live.workspace = workspace.New(c.workspaceDeps())
	return c
}

func approveAtomicDelete(t *testing.T, e *exchangeRig, user, id uuid.UUID) {
	t.Helper()
	actor := shared.Actor{UserID: user}
	if err := e.world.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1", user).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx := shared.WithActor(identityapp.WithBrowser(t.Context(), identityapp.NewLocator()), actor)
	_, csrf, err := e.service.PresentApproval(ctx, id)
	if err != nil {
		t.Fatal("present", err)
	}
	proof, err := e.service.VerifyApproval(ctx, id, csrf, "Tr0ub4dor&3")
	if err != nil {
		t.Fatal("verify", err)
	}
	if err := e.service.DecideApproval(ctx, id, csrf, true, proof); err != nil {
		t.Fatal("approve", err)
	}
}

func TestMCPIssueAtomicDeletion(t *testing.T) {
	t.Parallel()
	for _, scenario := range []string{"demotion-first", "delete-first", "lease-lost", "receipt-failed", "receipt-rejected", "response-lost", "revoked", "removed-while-queued"} {
		t.Run(scenario, func(t *testing.T) { testAtomicDelete(t, scenario) })
	}
}

func testAtomicDelete(t *testing.T, scenario string) {
	t.Helper()
	e := newExchangeRig(t)
	w := e.world
	id := w.ids["bob"]
	membership := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, id)[0]
	path := "/api/v0/workspace-members/" + membership.String()
	w.send(t, "alice", http.MethodPatch, path, `{"role":20}`, http.StatusOK)
	root, other := w.newWorkItem(t), w.newWorkItem(t)
	token := e.issuedToken(t, id, w.acme, "nerve.delegate", false)
	acc, err := e.service.Access(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	canDelete := func(access identity.DelegatedAccess) bool {
		for _, p := range access.Active.Projects {
			if p.ID == w.web {
				return slices.Contains(p.Rights, "W.delete")
			}
		}
		return false
	}
	if !canDelete(acc) {
		t.Fatal("expected delegation to delete as an administrator and project member")
	}
	c := atomicDeleteComposition(t, e)
	reviews, err := c.operationReviews()
	if err != nil {
		t.Fatal(err)
	}
	e.service.Reviews = reviews
	ctx := shared.WithActor(t.Context(), acc.Actor())
	query := func(name string, args map[string]any) mcp.Query {
		t.Helper()
		q, err := c.toolQuery(acc)
		if err != nil {
			t.Fatal(err)
		}
		q.Tool, q.Args = name, args
		bound, _, ok := q.Bind()
		if !ok {
			t.Fatal("operation unavailable", name)
		}
		return bound
	}
	start := query("archive_or_delete_issue", map[string]any{"action": "delete", "issue": "WEB-1", "request_key": "atomic-delete"})
	proposal, err := c.runOperation(ctx, e.service, acc, start)
	if err != nil || proposal.Status != "approval_required" {
		t.Fatal("prepare delete", proposal.Status, proposal.Code, err)
	}
	pending, err := reviews.store.ListPending(ctx, id, e.clock.Now(), 5)
	if err != nil || len(pending) != 1 || !pending[0].HighRisk {
		t.Fatal("pending deletion unavailable", err)
	}
	op := pending[0]
	approveAtomicDelete(t, e, id, op.ID)
	q := query("continue_operation", map[string]any{"operation_ref": proposal.Data["operation_ref"]})

	// A single statement on a separate connection checks that no observer
	// can see any effect before the native transaction commits. The last
	// count proves that all three rows have the same inserting transaction.
	check := func(want int) {
		t.Helper()
		var deleted, events, receipts, same int
		err := w.pool.QueryRow(pgtest.Soon(t), `SELECT
  (SELECT count(*) FROM issues WHERE id=$1 AND deleted_at IS NOT NULL),
  (SELECT count(*) FROM mcp_delete_events),
  (SELECT count(*) FROM mcp_operation_steps WHERE operation_id=$2 AND committed_at IS NOT NULL),
  (SELECT count(*) FROM issues i JOIN mcp_delete_events e ON e.issue_id=i.id
    JOIN mcp_operation_steps s ON s.operation_id=$2 AND s.step=0 AND s.status='ok' AND s.code='W.delete' AND s.events=1
    WHERE i.id=$1 AND i.xmin=e.xmin AND i.xmin=s.xmin)`, root, op.ID).Scan(&deleted, &events, &receipts, &same)
		if err != nil || deleted != want || events != want || receipts != want || same != want {
			t.Fatal("unexpected deleted/events/steps/same tx", deleted, events, receipts, same, err)
		}
	}
	check(0)
	if scenario == "receipt-rejected" {
		if _, err := w.pool.Exec(ctx, "ALTER TABLE mcp_operation_steps ADD CONSTRAINT test_reject_receipt CHECK(committed_at IS NULL)"); err != nil {
			t.Fatal(err)
		}
	}
	recoverLease := func(want int) {
		t.Helper()
		n, err := mcp.NewOperationRecovery(w.pool, c.tx.jobs, operationAudit(c.audit)).Recover(pgtest.Soon(t), e.clock.Now().Add(31*time.Second), 1)
		if err != nil || n != want {
			t.Fatal("recovery count", n, err)
		}
	}
	port := &interleavedDelete{NativePort: c.mcpNative(), lost: scenario == "response-lost"}
	port.before = func() {
		switch scenario {
		case "demotion-first":
			w.send(t, "alice", http.MethodPatch, path, `{"role":15}`, http.StatusOK)
		case "lease-lost":
			recoverLease(1)
		case "revoked":
			if result := e.post("revoke", url.Values{"token": {token}, "client_id": {"public"}}, ""); result.Code != http.StatusOK {
				t.Fatal("revoke", result.Code)
			}
		}
	}
	var downgrade <-chan answer
	req := newRequest(t, http.MethodPatch, w.base+path, w.tokens["alice"], []byte(`{"role":15}`))
	w.contract.CheckRequest(t, req)
	port.protected = func(ctx context.Context) {
		if scenario == "delete-first" {
			tx, ok := postgres.Tx(ctx)
			if !ok {
				t.Fatal("delegated guard outside transaction")
			}
			downgrade = sendInBackground(req)
			pgtest.WaitForStatementLockWaitBehind(t, w.pool, tx.Conn().PgConn(), 5*time.Second, "LockPermissionGuards")
			recoverLease(0)
		}
	}
	port.after = func(ctx context.Context, r mcp.NativeReceipt) error {
		tx, ok := postgres.Tx(ctx)
		if !ok || r.Issue != root || r.Events != 1 {
			t.Fatal("receipt not in deletion transaction")
		}
		var inside int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM issues i JOIN mcp_delete_events e ON i.id=e.issue_id
			JOIN mcp_operation_steps s ON s.operation_id=$2 AND s.committed_at IS NOT NULL
			WHERE i.id=$1 AND i.deleted_at IS NOT NULL AND e.xmin=i.xmin AND s.xmin=i.xmin`, root, op.ID).Scan(&inside); err != nil || inside != 1 {
			t.Fatal("uncommitted rows split across transactions", err)
		}
		check(0)
		if scenario == "receipt-failed" {
			return errors.New("test: abort after recording receipt")
		}
		return nil
	}
	guard := operationGuard{c, e.service, acc}
	engine := mcp.OperationEngine{Store: reviews.store, Vault: reviews.box, Guard: guard, CheckApproval: guard.check, Native: port, Details: detailPort{c.live.issue}, Now: e.clock.Now, RequestID: uuid.NewV7().String()}
	if scenario == "removed-while-queued" {
		runQueuedDelete(t, ctx, w, engine, q)
		if port.calls != 1 || port.guarded || port.attempted {
			t.Fatal("project lock recheck accepted a departed member")
		}
		check(0)
		return
	}
	result, err := engine.Run(ctx, q)
	if downgrade != nil {
		reply := receiveWithin(t, downgrade, 10*time.Second, "role change")
		if reply.err != nil || reply.res.StatusCode != http.StatusOK {
			t.Fatal("role change failed")
		}
		w.contract.CheckResponse(t, req, reply.res)
	}
	if err != nil || !port.guarded || port.calls != 1 {
		t.Fatal("native protection missing", result.Status, result.Code, err)
	}
	success := scenario == "delete-first" || scenario == "response-lost"
	if port.saved != (success || scenario == "receipt-failed") || port.attempted != (port.saved || scenario == "receipt-rejected") {
		t.Fatal("receipt callback incorrect", result.Status, result.Code)
	}
	if success {
		if result.Status != "ok" {
			t.Fatal("committed receipt not recovered", result.Status, result.Code)
		}
		check(1)
		replay, err := engine.Run(ctx, q)
		if err != nil || replay.Status != "ok" || port.calls != 1 {
			t.Fatal("terminal replay reissued a write", replay.Status, err)
		}
		check(1)
	} else {
		if result.Status == "ok" || result.Written {
			t.Fatal("rollback reported success")
		}
		check(0)
		if scenario == "lease-lost" {
			resumed, err := reviews.store.Owned(ctx, id, op.ID, false)
			if err != nil || resumed.Status != "prepared" || resumed.LeaseEpoch < 2 || len(resumed.Receipts) > 0 {
				t.Fatal("old execution modified recovered plan", err)
			}
		}
	}
	if scenario == "demotion-first" || scenario == "delete-first" {
		current, err := e.service.RevalidateRead(ctx, acc)
		if err != nil || current.Active.Epoch != acc.Active.Epoch || canDelete(current) || !canDelete(acc) {
			t.Fatal("stale right or overwritten initial permissions", err)
		}
		if c.mcpRecheck(ctx, e.service, acc) == nil {
			t.Fatal("demotion did not prevent response release")
		}
		if _, err := port.Inspect(start.Scoped(ctx, "R.issue"), mcp.NativeStep{Right: "W.delete", Workspace: w.acme, Project: w.web, Issue: other}); err == nil {
			t.Fatal("another deletion remained available after demotion")
		}
	}
}

// Hold the final row updated by the REST removal. Its project lock prevents
// the delegated transaction from advancing after the initial precheck.
func runQueuedDelete(t *testing.T, ctx context.Context, w issueWorld, engine mcp.OperationEngine, q mcp.Query) {
	t.Helper()
	id := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"])[0]
	holder := holding(t, w.pool, "SELECT id FROM project_members WHERE id=$1 FOR UPDATE", id)
	req := newRequest(t, http.MethodDelete, w.base+"/api/v0/project-members/"+id.String(), w.tokens["alice"], nil)
	w.contract.CheckRequest(t, req)
	depart := sendInBackground(req)
	pgtest.WaitForStatementLockWaitBehind(t, w.pool, holder.Conn().PgConn(), 5*time.Second, "EndMember")
	done := make(chan bool, 1)
	go func() {
		result, err := engine.Run(ctx, q)
		done <- err == nil && result.Status != "ok" && !result.Written
	}()
	pgtest.WaitForStatementLockWaitOn(t, w.pool, "projects", 5*time.Second, "LockProjects")
	release(t, holder)
	reply := receiveWithin(t, depart, 10*time.Second, "project member removal")
	if reply.err != nil || reply.res.StatusCode != http.StatusNoContent {
		t.Fatal("project member removal failed")
	}
	w.contract.CheckResponse(t, req, reply.res)
	if !receiveWithin(t, done, 10*time.Second, "waiting deletion") {
		t.Fatal("queued deletion reported success")
	}
}
