package pgtest

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// Hold runs lock in a transaction of tx of its own and keeps the transaction
// open, and so the locks lock took, until end is called, which commits it and
// returns its error. The lock not taken, or the transaction not ended, within
// 10s fails the test rather than hang it. The test's cleanup calls end too, so
// that a test that fails still gives back the connection, which the pool's
// Close waits for.
func Hold(t testing.TB, tx *postgres.TxManager, lock func(ctx context.Context) error) (end func() error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	locked, release, held := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	go func() {
		held <- tx.WithinTx(ctx, func(ctx context.Context) error {
			if err := lock(ctx); err != nil {
				return err
			}
			close(locked)
			select {
			case <-release:
				return nil
			case <-ctx.Done():
				return ctx.Err()
			}
		})
	}()
	select {
	case <-locked:
	case err := <-held:
		cancel()
		t.Fatalf("taking the lock: %v", err)
	case <-ctx.Done():
		cancel()
		t.Fatal("the lock was not taken within 10s")
	}
	end = sync.OnceValue(func() error {
		defer cancel()
		close(release)
		select {
		case err := <-held:
			return err
		case <-ctx.Done():
			return errors.New("the transaction holding the lock did not end within 10s")
		}
	})
	t.Cleanup(func() {
		if err := end(); err != nil {
			t.Errorf("the transaction holding the lock: %v", err)
		}
	})
	return end
}

// WithLockTimeout runs fn in a transaction on pool that waits for a lock no
// longer than d (postgres.LockNotAvailable), so that a lock another holds
// answers an error instead of a wait. Its waits for a connection end soon
// (Soon).
func WithLockTimeout(t testing.TB, pool *pgxpool.Pool, d time.Duration, fn func(ctx context.Context) error) error {
	t.Helper()
	return postgres.NewTxManager(pool, 2*time.Second, postgres.LockTimeout(d)).WithinTx(Soon(t), fn)
}
