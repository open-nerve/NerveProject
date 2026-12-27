package bootstrap

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// lockedTables begins a transaction on pool that holds tables, a list, in
// mode until it is released or the test ends, once no fan-out of the fixture's
// writes is left to queue on them, or to deadlock with them as they are locked
// in turn (waitForFanouts).
func lockedTables(t *testing.T, pool *pgxpool.Pool, tables, mode string) pgx.Tx {
	t.Helper()
	waitForFanouts(t, pool)
	tx, err := pool.Begin(pgtest.Soon(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	if _, err := tx.Exec(pgtest.Soon(t), "LOCK TABLE "+tables+" IN "+mode+" MODE"); err != nil {
		t.Fatal(err)
	}
	return tx
}

// release rolls tx back.
func release(t *testing.T, tx pgx.Tx) {
	t.Helper()
	if err := tx.Rollback(context.Background()); err != nil {
		t.Fatal(err)
	}
}

// holding acquires one fixture row within a bounded wait for an earlier owner,
// once no fan-out of the fixture's writes is left to queue on it (waitForFanouts).
// The returned transaction keeps the lock until the caller or test cleanup releases it.
// heldBy and lockOn below retain NOWAIT for lock-property assertions.
func holding(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) pgx.Tx {
	t.Helper()
	waitForFanouts(t, pool)
	tx, err := acquireFixtureRow(t.Context(), pool, sql, args...)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if err := tx.Rollback(ctx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
			t.Error(err)
		}
	})
	return tx
}

// heldBy reports whether a transaction holds the one row the lock sql
// states, with args, NOWAIT: it answers lock_not_available (55P03) at once
// while one does. Its wait for a connection of the pool ends soon.
func heldBy(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) bool {
	t.Helper()
	sql += " NOWAIT"
	tag, err := pool.Exec(pgtest.Soon(t), sql, args...)

	switch {
	case postgres.LockNotAvailable(err):
		return true
	case err != nil || tag.RowsAffected() != 1:
		t.Fatalf("%s: %v, %v; want one row", sql, tag, err)
	}
	return false
}

// lockOn is the strongest row lock other transactions hold on the one row
// of from, a table and its WHERE clause over args: FOR UPDATE when a FOR
// KEY SHARE NOWAIT of it fails (heldBy), FOR NO KEY UPDATE when a FOR
// SHARE NOWAIT does, FOR SHARE when a FOR NO KEY UPDATE NOWAIT does, FOR
// KEY SHARE when a FOR UPDATE NOWAIT does, and "no lock" when none fails.
// Each lock it takes ends with its statement.
func lockOn(t *testing.T, pool *pgxpool.Pool, from string, args ...any) string {
	t.Helper()
	modes := []string{"FOR KEY SHARE", "FOR SHARE", "FOR NO KEY UPDATE", "FOR UPDATE"}
	for i, mode := range modes {
		if heldBy(t, pool, "SELECT 1 FROM "+from+" "+mode, args...) {
			return modes[len(modes)-1-i]
		}
	}
	return "no lock"
}
