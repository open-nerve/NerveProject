package pgtest

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Rescanning is a pool on pool's database whose every connection is kept
// from hashing, merging, materializing, sorting and index scans, so that a
// subquery a statement joins to its table runs again for each of the table's
// rows. A batch that locks its rows in such a subquery then locks the next
// ones each time, past those it already wrote and past its limit; one that
// reads its locked rows once takes its limit whatever the plan (M7-M8-05).
// For the two to differ, the rows lie in the table in the order the batch
// takes them: each next one is then still ahead of the table's scan.
func Rescanning(t testing.TB, pool *pgxpool.Pool) *pgxpool.Pool {
	t.Helper()
	cfg := pool.Config()
	for _, setting := range []string{"enable_hashagg", "enable_hashjoin", "enable_mergejoin", "enable_material", "enable_sort", "enable_indexscan",
		"enable_bitmapscan"} {
		cfg.ConnConfig.RuntimeParams[setting] = "off"
	}
	rescanning, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatalf("pgtest: %v", err)
	}
	t.Cleanup(rescanning.Close)
	return rescanning
}
