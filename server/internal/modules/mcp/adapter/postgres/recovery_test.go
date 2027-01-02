package postgresadapter_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
	"uuid"

	repository "github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func (f fixture) claim(t *testing.T, op app.OperationRecord) app.OperationRecord {
	t.Helper()
	_, fresh, err := f.s.Create(t.Context(), op)
	if err != nil || !fresh {
		t.Fatalf("intent: %v", err)
	}
	a, err := f.s.Claim(t.Context(), op.Binding, op.ID, at, at.Add(time.Minute))
	if err != nil || a.LeaseEpoch != 1 {
		t.Fatalf("lease: %v", err)
	}
	return a
}
func receipt(step int) app.StepReceipt {
	return app.StepReceipt{Step: step, Status: "ok", Code: "W.create", Fields: []string{"state", "name"}, Sequence: 15, Count: 1, Bindings: 2, Subscriptions: 1, Events: 3, Versions: 1,
		Resources: []uuid.UUID{uuid.NewV7()}, Revision: at.Format(time.RFC3339Nano), At: at.Add(time.Second)}
}
func (f fixture) recover(t *testing.T, when time.Time, want int) {
	t.Helper()
	other := repository.New(f.pool, f.tx)
	n, err := other.Recover(pgtest.Soon(t), when, 20)
	if err != nil || n != want {
		t.Fatalf("recovered %d expected %d: %v", n, want, err)
	}
}
func (f fixture) view(t *testing.T, op app.OperationRecord, when time.Time, want string, steps int) app.OperationRecord {
	t.Helper()
	got, err := f.s.Get(t.Context(), op.Binding, op.ID, when)
	if err != nil || got.Status != want || len(got.Receipts) != steps {
		t.Fatalf("status %s steps %d expected %s/%d: %v", got.Status, len(got.Receipts), want, steps, err)
	}
	return got
}

func TestMCPRecoverySeparatesOldLease(t *testing.T) {
	t.Parallel()
	f := setup(t)
	old := f.claim(t, intent())
	ctx := t.Context()
	if err := f.s.Renew(ctx, old.ID, old.LeaseEpoch, at.Add(30*time.Second), at.Add(2*time.Minute)); err != nil {
		t.Fatal(err)
	}
	f.recover(t, at.Add(time.Minute), 0)
	now := at.Add(2 * time.Minute)
	var wg sync.WaitGroup
	start := make(chan struct{})
	counts := make(chan int, 2)
	for range 2 {
		wg.Go(func() {
			<-start
			n, err := repository.New(f.pool, f.tx).Recover(ctx, now, 1)
			if err != nil {
				t.Error(err)
			}
			counts <- n
		})
	}
	close(start)
	wg.Wait()
	if <-counts+<-counts != 1 {
		t.Fatal("recovery not exclusive")
	}
	got := f.view(t, old, now, "prepared", 0)
	if got.LeaseEpoch <= old.LeaseEpoch {
		t.Fatal("stale generation survived takeover")
	}
	fresh, err := f.s.Claim(ctx, old.Binding, old.ID, now, now.Add(time.Minute))
	if err != nil || fresh.LeaseEpoch <= got.LeaseEpoch {
		t.Fatal("fresh claim unavailable")
	}
	stale := f.tx.WithinTx(ctx, func(ctx context.Context) error { return f.s.Receipt(ctx, old.ID, old.LeaseEpoch, receipt(0)) })
	if !errors.Is(stale, app.ErrOperationLease) {
		t.Fatal("late receipt was accepted")
	}
	if !errors.Is(f.s.Finish(ctx, old.ID, old.LeaseEpoch, "failed", now), app.ErrOperationLease) {
		t.Fatal("late claimant settled new operation")
	}
	f.count(t, "SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL", 0)
}

func TestMCPRecoveryLockedAndRolledBack(t *testing.T) {
	t.Parallel()
	for _, scenario := range []string{"late-commit", "rollback", "receipt-failed", "late-commit-partial"} {
		t.Run(scenario, func(t *testing.T) {
			f := setup(t)
			ctx := t.Context()
			op := intent()
			if scenario == "late-commit-partial" {
				op.StepCount = 2
			}
			old := f.claim(t, op)
			if _, err := f.pool.Exec(ctx, "CREATE TABLE native_effect (marker integer PRIMARY KEY)"); err != nil {
				t.Fatal(err)
			}
			if err := f.s.Receipt(ctx, old.ID, 1, receipt(0)); !errors.Is(err, app.ErrOperationState) {
				t.Fatal("receipt outside transaction")
			}
			locked, release := make(chan struct{}), make(chan struct{})
			unblock := sync.OnceFunc(func() { close(release) })
			defer unblock()
			errc := make(chan error, 1)
			rollback := errors.New("forced rollback")
			go func() {
				errc <- f.tx.WithinTx(ctx, func(ctx context.Context) error {
					if err := f.s.ProtectLease(ctx, op.ID); err != nil {
						return err
					}
					if err := f.s.ProtectReceipt(ctx, op.ID, 0); err != nil {
						return err
					}
					if _, err := postgres.DB(ctx, f.pool).Exec(ctx, "INSERT INTO native_effect VALUES(1)"); err != nil {
						return err
					}
					r := receipt(0)
					if scenario == "receipt-failed" {
						r.Code = "invalid code"
					}
					if err := f.s.Receipt(ctx, op.ID, old.LeaseEpoch, r); err != nil {
						return err
					}
					close(locked)
					select {
					case <-release:
					case <-ctx.Done():
						return ctx.Err()
					}
					if scenario == "rollback" {
						return rollback
					}
					return nil
				})
			}()
			now := at.Add(2 * time.Minute)
			if scenario == "receipt-failed" {
				if err := <-errc; err == nil {
					t.Fatal("invalid receipt committed")
				}
			} else {
				select {
				case <-locked:
				case err := <-errc:
					t.Fatalf("step failed: %v", err)
				case <-time.After(5 * time.Second):
					t.Fatal("step did not lock")
				}
				f.recover(t, now, 0)
				f.view(t, op, now, "pending", 0)
				f.count(t, "SELECT count(*) FROM native_effect", 0)
				unblock()
				err := <-errc
				if scenario == "rollback" && !errors.Is(err, rollback) || scenario != "rollback" && err != nil {
					t.Fatal("unexpected commit result")
				}
			}
			f.recover(t, now, 1)
			f.recover(t, now, 0)
			want, n := "prepared", 0
			if scenario == "late-commit" {
				want, n = "ok", 1
			}
			if scenario == "late-commit-partial" {
				want, n = "partial", 1
			}
			got := f.view(t, op, now, want, n)
			if n > 0 && (got.Receipts[0].Sequence != 15 || got.Receipts[0].Events != 3 || len(got.Receipts[0].Resources) != 1) {
				t.Fatal("lost step metadata")
			}
			f.count(t, "SELECT count(*) FROM native_effect", n)
			f.count(t, "SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL", n)
		})
	}
}
func TestMCPUnknownAndExpiry(t *testing.T) {
	t.Parallel()
	f := setup(t)
	external := intent()
	external.External = true
	f.claim(t, external)
	f.recover(t, at.Add(time.Minute), 1)
	got := f.view(t, external, at.Add(time.Minute), "unknown", 0)
	if len(got.Plan) > 0 {
		t.Fatal("unverified operation retained executable plan")
	}
	if _, err := f.s.Claim(t.Context(), external.Binding, external.ID, at.Add(time.Minute), at.Add(2*time.Minute)); err == nil {
		t.Fatal("unknown operation retried")
	}
	op := f.claim(t, intent())
	f.recover(t, op.ExpiresAt, 1)
	got = f.view(t, op, op.ExpiresAt, "failed", 0)
	if got.FailureCode != "expired" || len(got.Plan) > 0 {
		t.Fatal("expired intent reopened")
	}
	pending := f.claim(t, intent())
	if _, err := f.s.Cleanup(t.Context(), at.Add(8*24*time.Hour), 50); err != nil {
		t.Fatal(err)
	}
	f.view(t, pending, at.Add(8*24*time.Hour), "pending", 0)
	f.recover(t, at.Add(8*24*time.Hour), 1)
	f.view(t, pending, at.Add(8*24*time.Hour), "unknown", 0)
}

func TestMCPRecoveryMissingEvidence(t *testing.T) {
	t.Parallel()
	f := setup(t)
	op := f.claim(t, intent())
	// Owner-only negative control. The runtime role has no standalone
	// permission to erase a step or its receipt.
	if _, err := f.pool.Exec(t.Context(), "DELETE FROM mcp_operation_steps WHERE operation_id=$1", op.ID); err != nil {
		t.Fatal(err)
	}
	now := at.Add(time.Minute)
	f.recover(t, now, 1)
	got := f.view(t, op, now, "unknown", 0)
	if got.FailureCode != "missing_evidence" || len(got.Plan) > 0 {
		t.Fatal("missing step treated as proof of no effect")
	}
	if _, err := f.s.Claim(t.Context(), op.Binding, op.ID, now, op.ExpiresAt); err == nil {
		t.Fatal("missing evidence was retryable")
	}
}

func TestMCPConcurrentStepAndSettlement(t *testing.T) {
	t.Parallel()
	f := setup(t)
	ctx := t.Context()
	if _, err := f.pool.Exec(ctx, "CREATE TABLE native_effect (marker integer)"); err != nil {
		t.Fatal(err)
	}
	planned := intent()
	planned.StepCount = 2
	op := f.claim(t, planned)
	if err := f.s.Finish(ctx, op.ID, op.LeaseEpoch, "ok", at); !errors.Is(err, app.ErrOperationState) {
		t.Fatal("invented success was accepted")
	}
	start := make(chan struct{})
	results := make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			s := repository.New(f.pool, f.tx)
			results <- f.tx.WithinTx(ctx, func(ctx context.Context) error {
				if err := s.ProtectLease(ctx, op.ID); err != nil {
					return err
				}
				if err := s.ProtectReceipt(ctx, op.ID, 0); err != nil {
					return err
				}
				if _, err := postgres.DB(ctx, f.pool).Exec(ctx, "INSERT INTO native_effect VALUES(1)"); err != nil {
					return err
				}
				return s.Receipt(ctx, op.ID, op.LeaseEpoch, receipt(0))
			})
		}()
	}
	close(start)
	a, b := <-results, <-results
	if (a == nil) == (b == nil) || !errors.Is(a, app.ErrOperationState) && !errors.Is(b, app.ErrOperationState) {
		t.Fatal("both or neither competing workers succeeded")
	}
	f.count(t, "SELECT count(*) FROM native_effect", 1)
	f.count(t, "SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL", 1)
	if err := f.s.Finish(ctx, op.ID, op.LeaseEpoch, "partial", at.Add(2*time.Second)); err != nil {
		t.Fatal(err)
	}
	follow, err := f.s.Claim(ctx, op.Binding, op.ID, at.Add(3*time.Second), at.Add(2*time.Minute))
	if err != nil || follow.LeaseEpoch <= op.LeaseEpoch || len(follow.Receipts) != 1 {
		t.Fatal("resumed without the original receipt")
	}
	if err := f.tx.WithinTx(ctx, func(ctx context.Context) error { return f.s.Receipt(ctx, op.ID, follow.LeaseEpoch, receipt(0)) }); err == nil {
		t.Fatal("duplicate receipt")
	}
	r := receipt(1)
	r.Status = "unchanged"
	r.At = at.Add(4 * time.Second)
	if err := f.tx.WithinTx(ctx, func(ctx context.Context) error { return f.s.Receipt(ctx, op.ID, follow.LeaseEpoch, r) }); err != nil {
		t.Fatal(err)
	}
	if err := f.s.Finish(ctx, op.ID, follow.LeaseEpoch, "unchanged", at.Add(5*time.Second)); !errors.Is(err, app.ErrOperationState) {
		t.Fatal("erased a known effect by reporting unchanged")
	}
	f.recover(t, at.Add(2*time.Minute), 1)
	got := f.view(t, op, at.Add(2*time.Minute), "ok", 2)
	if len(got.Plan) > 0 || got.Receipts[0].Status != "ok" || got.Receipts[1].Status != "unchanged" {
		t.Fatal("inconsistent final projection")
	}
	f.count(t, "SELECT count(*) FROM native_effect", 1)
}

func TestMCPUnresumablePartial(t *testing.T) {
	t.Parallel()
	f := setup(t)
	ctx := t.Context()
	for _, external := range []bool{false, true} {
		op := intent()
		op.StepCount = 2
		op.External = external
		leased := f.claim(t, op)
		if err := f.tx.WithinTx(ctx, func(ctx context.Context) error { return f.s.Receipt(ctx, op.ID, leased.LeaseEpoch, receipt(0)) }); err != nil {
			t.Fatal(err)
		}
		when := at.Add(time.Minute)
		expected := "unknown"
		if external {
			f.recover(t, when, 1)
		} else {
			expected = "partial"
			if err := f.s.EndExecution(ctx, op.ID, leased.LeaseEpoch, expected, "target_changed", when); err != nil {
				t.Fatal(err)
			}
		}
		got := f.view(t, op, when, expected, 1)
		if len(got.Plan) > 0 || got.FailureCode == "" {
			t.Fatal("stale execution material")
		}
		if _, err := f.s.Claim(ctx, op.Binding, op.ID, when, op.ExpiresAt); err == nil {
			t.Fatal("unverified partial retried")
		}
	}
}
