package bootstrap

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

func TestMCPRecoveryOnRuntimeRole(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	ctx := t.Context()
	tx := newTransactions(roles.server, testDatabaseConfig)
	record := operationAudit(audit.Provide(roles.server))
	ledger := mcp.NewOperationStore(roles.server, tx.requests, record)
	now := time.Now().UTC().Truncate(time.Microsecond).Add(-2 * time.Minute)
	binding := mcp.Binding{User: uuid.NewV7(), Workspace: uuid.NewV7(), Grant: uuid.NewV7(), Connection: uuid.NewV7(),
		Version: 1, Issuer: testPublicURL, Resource: testPublicURL + "/api/mcp", Client: "registered"}
	op := mcp.OperationRecord{ID: uuid.NewV7(), Binding: binding, Status: "prepared", Tool: "create_issue", Plan: []byte("opaque"), StepCount: 1,
		KeyDigest: strings.Repeat("a", 64), ArgsDigest: strings.Repeat("b", 64), PlanDigest: strings.Repeat("c", 64), CreatedAt: now, ExpiresAt: now.Add(10 * time.Minute)}
	if _, _, err := ledger.Create(ctx, op); err != nil {
		t.Fatal(err)
	}
	claim, err := ledger.Claim(ctx, binding, op.ID, now, now.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	err = tx.requests.WithinTx(ctx, func(ctx context.Context) error {
		if err := ledger.ProtectLease(ctx, op.ID); err != nil {
			return err
		}
		if err := ledger.ProtectReceipt(ctx, op.ID, 0); err != nil {
			return err
		}
		r, err := ledger.Current(ctx, op.ID)
		if err != nil {
			return err
		}
		if r.LeaseEpoch != claim.LeaseEpoch || len(r.Receipts) > 0 {
			return errors.New("invalid initial lease")
		}
		return ledger.Receipt(ctx, op.ID, r.LeaseEpoch, mcp.StepReceipt{Step: 0, Status: "ok", Code: "W.create", Resources: []uuid.UUID{uuid.NewV7()}, At: now.Add(time.Second)})
	})
	if err != nil {
		t.Fatal(err)
	}
	// Pending input is separate from the operation ledger and is erased
	// by the same startup worker, even with the public endpoint disabled.
	pending := mcp.NewChoiceStore(roles.server, tx.requests)
	if err := pending.SaveChoice(ctx, uuid.NewV7(), []byte("opaque"), now, now.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	// No Finish: simulate a lost response and process exit. The next server,
	// even with the public entry disabled, reconciles via its startup worker.
	cfg := testConfig(t, roles.serverURL, false)
	cfg.MCP.RecoveryInterval = atStart
	startApp(t, cfg, migrations.FS())
	waitForStartupRuns(t, roles.server, mcpRecoveryKind)
	if len(queryIDs(t, roles.server, "SELECT id FROM mcp_choices")) != 0 {
		t.Fatal("retained expired pending input")
	}
	reopened := mcp.NewOperationStore(roles.server, tx.requests, record)
	got, err := reopened.Get(ctx, binding, op.ID, time.Now())
	if err != nil || got.Status != "ok" || got.LeaseEpoch <= claim.LeaseEpoch || len(got.Receipts) != 1 || len(got.Plan) > 0 {
		t.Fatal("startup failed to reconcile committed step")
	}
	worker := mcp.NewOperationRecovery(roles.server, tx.jobs, record)
	expire := got.UpdatedAt.Add(7 * 24 * time.Hour)
	if n, err := worker.Cleanup(ctx, expire.Add(-time.Microsecond), 100); err != nil || n != 0 {
		t.Fatal("receipt expired too early")
	}
	if _, err := ledger.Find(ctx, binding, op.Tool, op.KeyDigest, expire); !errors.Is(err, mcp.ErrOperationExpired) {
		t.Fatal("receipt available at expiry")
	}
	if n, err := worker.Cleanup(ctx, expire, 100); err != nil || n != 1 {
		t.Fatalf("receipt retirement: %d %v", n, err)
	}
	var ops, steps, keys int
	const query = `SELECT (SELECT count(*) FROM mcp_operations),(SELECT count(*) FROM mcp_operation_steps),(SELECT count(*) FROM mcp_operation_keys)`
	if err := roles.server.QueryRow(pgtest.Soon(t), query).Scan(&ops, &steps, &keys); err != nil || ops != 0 || steps != 0 || keys != 1 {
		t.Fatal("retired record retained data beyond the digest")
	}
	reissue := func(when time.Time) (bool, error) {
		copy := op
		copy.ID = uuid.NewV7()
		copy.CreatedAt = when
		copy.ExpiresAt = when.Add(10 * time.Minute)
		_, fresh, err := ledger.Create(ctx, copy)
		return fresh, err
	}
	forget := expire.Add(30 * 24 * time.Hour)
	if ok, err := reissue(forget.Add(-time.Microsecond)); ok || !errors.Is(err, mcp.ErrOperationExpired) {
		t.Fatal("forgot key before rejection window expired")
	}
	if n, err := worker.Cleanup(ctx, forget, 100); err != nil || n != 1 {
		t.Fatal("digest not removed at second boundary")
	}
	if ok, err := reissue(forget); !ok || err != nil {
		t.Fatal("digest incorrectly blocked a fresh intent")
	}
}

// Start independent workers against the same disposable database. Neither
// may wait on a business transaction while scanning for expired leases.
func recoverInParallel(t *testing.T, e *exchangeRig, want int) {
	t.Helper()
	type result struct {
		count int
		err   error
	}
	now := e.clock.Now()
	start := make(chan struct{})
	done := make(chan result, 2)
	for range 2 {
		c := e.composition
		worker := mcp.NewOperationRecovery(e.world.pool, c.tx.jobs, operationAudit(c.audit))
		go func() {
			<-start
			n, err := worker.Recover(t.Context(), now, 1)
			done <- result{n, err}
		}()
	}
	close(start)
	count := 0
	for range 2 {
		r := receiveWithin(t, done, 5*time.Second, "lease scan")
		if r.err != nil {
			t.Fatal("recovery", r.err)
		}
		count += r.count
	}
	if count != want {
		t.Fatal("incorrect number of fenced operations", count, want)
	}
}

func recoveryDecision(t *testing.T, a map[string]any, status, next string) {
	t.Helper()
	follow, _ := a["next"].(map[string]any)
	name, _ := follow["tool"].(string)
	if a["status"] != status || name != next || a["written"] != false {
		t.Fatal("unexpected operation state, next tool or write", a["status"], a["code"], name, a["written"])
	}
	if next != "" {
		data, _ := a["data"].(map[string]any)
		args, _ := follow["arguments"].(map[string]any)
		ref, _ := data["operation_ref"].(string)
		if ref == "" || len(args) != 1 || args["operation_ref"] != ref {
			t.Fatal("next step is not bound to the operation")
		}
	}
}

func TestMCPRecovery(t *testing.T) {
	t.Parallel()
	t.Run("abandoned-claim", abandonedClaim)
	t.Run("comment", func(t *testing.T) { lostCommit(t, false) })
	t.Run("consume-draft", func(t *testing.T) { lostCommit(t, true) })
	t.Run("request-identity", requestIdentity)
}

func abandonedClaim(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w, c := e.world, e.composition
	d := e.delegateIssues(t, "alice", nil)
	h := recoveryResource(t, e)
	noKey := map[string]any{"project": "WEB", "title": "Prepared"}
	data := d.tool(t, "create_issue", noKey, "prepared")
	ref := map[string]any{"operation_ref": data["operation_ref"]}
	q := memberQuery(t, d)
	id := queryIDs(t, w.pool, "SELECT id FROM mcp_operations WHERE tool='create_issue'")[0]
	ledger := mcp.NewOperationStore(w.pool, c.tx.requests, operationAudit(c.audit))
	now := e.clock.Now()
	claim, err := ledger.Claim(t.Context(), q.Binding, id, now, now.Add(30*time.Second))
	if err != nil || claim.LeaseEpoch != 1 {
		t.Fatal("claim", err)
	}
	// Stop without entering a business transaction. Even past its deadline
	// only a recovery can make an abandoned operation claimable again.
	e.clock.Advance(31 * time.Second)
	for _, tool := range []string{"get_operation", "continue_operation"} {
		a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", tool, ref)
		recoveryDecision(t, a, "pending", "get_operation")
	}
	recoverInParallel(t, e, 1)
	a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", "get_operation", ref)
	recoveryDecision(t, a, "prepared", "continue_operation")
	if err := ledger.Finish(t.Context(), id, claim.LeaseEpoch, "failed", now); !errors.Is(err, mcp.ErrOperationLease) {
		t.Fatal("old worker settled the recovered operation", err)
	}
	if len(queryIDs(t, w.pool, "SELECT id FROM issues")) != 0 {
		t.Fatal("recovery replayed an abandoned command")
	}
	for _, id := range []int{80, 81} {
		out := recoveryReply(t, receiveWithin(t, recoveringPost(t, d, h, id, "continue_operation", ref), 5*time.Second, "resume"), id)
		if out["status"] != "ok" || out["written"] != (id == 80) {
			t.Fatal("continuation replay")
		}
	}
	var count, events, steps int
	if err := w.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM issues),
    (SELECT count(*) FROM recovery_events WHERE kind='issue.created'),
    (SELECT count(*) FROM mcp_operation_steps WHERE operation_id=$1 AND committed_at IS NOT NULL AND lease_epoch>$2)`,
		id, claim.LeaseEpoch).Scan(&count, &events, &steps); err != nil || count != 1 || events != 1 || steps != 1 {
		t.Fatal("abandoned-claim evidence", count, events, steps, err)
	}
}

// Hold an actual business transaction at receipt write, run two workers,
// lose the settlement after commit, then have two fresh workers compete.
// A transport retry cannot be the mechanism that decides what committed.
func lostCommit(t *testing.T, draft bool) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	d := e.delegateIssues(t, "alice", nil)
	h := recoveryResource(t, e)
	var ref, publish map[string]any
	var id uuid.UUID
	if draft {
		w.draftIn(t, `{"name":"Publish once"}`)
		publish = draftCommand(t, d, "publish")
		publish["request_key"] = "published"
		ref, _, id, _ = d.approveAs(t, "manage_drafts", publish)
	} else {
		w.newWorkItem(t)
		data := d.tool(t, "discuss_issue", map[string]any{"action": "add", "issue": "WEB-1", "text": "Once"}, "prepared")
		ref = map[string]any{"operation_ref": data["operation_ref"]}
		id = queryIDs(t, w.pool, "SELECT id FROM mcp_operations WHERE tool='discuss_issue'")[0]
	}
	check := func(want int) {
		t.Helper()
		var rows, steps, events, together int
		err := w.pool.QueryRow(t.Context(), `SELECT
        (CASE WHEN $2 THEN (SELECT count(*) FROM issues) ELSE (SELECT count(*) FROM issue_comments) END),
        (SELECT count(*) FROM mcp_operation_steps WHERE operation_id=$1 AND committed_at IS NOT NULL),
        (SELECT count(*) FROM recovery_events),
        (SELECT count(*) FROM recovery_events e JOIN mcp_operation_steps s ON e.xmin=s.xmin AND s.operation_id=$1
        WHERE ($2 AND e.kind='issue.created' AND EXISTS (SELECT 1 FROM draft_issues d WHERE d.deleted_at IS NOT NULL AND d.xmin=e.xmin))
           OR (NOT $2 AND e.kind='issue.comment_created' AND EXISTS(SELECT 1 FROM issue_comments c WHERE c.xmin=e.xmin)))`, id, draft).Scan(&rows, &steps, &events, &together)
		if err != nil || rows != want || steps != want || events != want || together != want {
			t.Fatal("business, steps, events, shared transaction", rows, steps, events, together, err)
		}
	}
	// Force only the post-commit transition to fail. There is no trigger
	// on the native tables or on the business transaction's outcome.
	if _, err := w.pool.Exec(t.Context(), `
        CREATE FUNCTION fail_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'fixture loss'; END; $$;
        CREATE TRIGGER fail_settlement BEFORE UPDATE OF status ON mcp_operations
        FOR EACH ROW WHEN (OLD.status='pending' AND NEW.status='ok') EXECUTE FUNCTION fail_settlement()`); err != nil {
		t.Fatal(err)
	}
	holder := holdRecoveryReceipt(t, e, id)
	original := recoveringPost(t, d, h, 70, "continue_operation", ref)
	pgtest.WaitForStatementLockWaitBehind(t, w.pool, holder.Conn().PgConn(), 5*time.Second, "SaveStep")
	e.clock.Advance(31 * time.Second)
	recoverInParallel(t, e, 0)
	check(0)
	release(t, holder)
	out := recoveryReply(t, receiveWithin(t, original, 5*time.Second, "lost settlement"), 70)
	recoveryDecision(t, out, "unknown", "get_operation")
	check(1)
	if _, err := w.pool.Exec(t.Context(), "DROP TRIGGER fail_settlement ON mcp_operations"); err != nil {
		t.Fatal(err)
	}
	for _, tool := range []string{"get_operation", "continue_operation"} {
		a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", tool, ref)
		recoveryDecision(t, a, "pending", "get_operation")
	}
	if draft {
		a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", "manage_drafts", publish)
		recoveryDecision(t, a, "pending", "get_operation")
	}
	recoverInParallel(t, e, 1)
	for _, tool := range []string{"get_operation", "continue_operation"} {
		a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", tool, ref)
		recoveryDecision(t, a, "ok", "")
	}
	if draft {
		a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", "manage_drafts", publish)
		recoveryDecision(t, a, "ok", "")
	}
	check(1)
}

func requestIdentity(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	h := recoveryResource(t, e)
	create := func(key, title string) map[string]any {
		return map[string]any{"project": "WEB", "title": title, "request_key": key}
	}
	call := func(id int, key, title string) map[string]any {
		t.Helper()
		args := create(key, title)
		return recoveryReply(t, receiveWithin(t, recoveringPost(t, d, h, id, "create_issue", args), 5*time.Second, "creation"), id)
	}
	// Lose a response completely. Change the JSON-RPC id, then separately
	// test the business key and a deliberately repeated human title.
	_ = receiveWithin(t, recoveringPost(t, d, h, 601, "create_issue", create("first", "Repeated")), 5*time.Second, "creation")
	byKey := map[string]any{"tool": "create_issue", "request_key": "first"}
	a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", "get_operation", byKey)
	recoveryDecision(t, a, "ok", "")
	replay := call(602, "first", "Repeated")
	recoveryDecision(t, replay, "ok", "")
	if a := call(603, "first", "Different"); a["code"] != "request_key_conflict" || a["written"] == true {
		t.Fatal("different arguments reused a key", a["status"], a["code"])
	}
	if a := call(602, "second", "Repeated"); a["status"] != "ok" || a["written"] != true {
		t.Fatal("new intention deduplicated by transport id or title")
	}
	var issues, events, operations, steps int
	if err := e.world.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM issues),(SELECT count(*) FROM recovery_events),
    (SELECT count(*) FROM mcp_operations),(SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL)`).
		Scan(&issues, &events, &operations, &steps); err != nil || issues != 2 || events != 2 || operations != 2 || steps != 2 {
		t.Fatal("unexpected key evidence", issues, events, operations, steps, err)
	}
}
