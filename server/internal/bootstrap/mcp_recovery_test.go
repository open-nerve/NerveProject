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
	binding := mcp.Binding{User: uuid.NewV7(), Workspace: uuid.NewV7(), Grant: uuid.NewV7(), Connection: uuid.NewV7(), Version: 1, Issuer: testPublicURL, Resource: testPublicURL + "/api/mcp", Client: "registered"}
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
	// No Finish: simulate a lost response and process exit. The next server,
	// even with the public entry disabled, reconciles via its startup worker.
	cfg := testConfig(t, roles.serverURL, false)
	cfg.MCP.RecoveryInterval = atStart
	startApp(t, cfg, migrations.FS())
	waitForStartupRuns(t, roles.server, mcpRecoveryKind)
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
