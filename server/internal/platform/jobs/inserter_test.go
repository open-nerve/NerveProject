package jobs

import (
	"context"
	"strings"
	"testing"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The kinds said before New are the ones an inserter takes after it, alone or
// among others; one said later, or never, is refused where it is inserted,
// though the program works it, so that forgetting to say one shows at once.
// Before New, and so without a runner, it takes every kind.
func TestInserterTakesTheKindsSaid(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	inserter, err := NewInserter(pool)
	if err != nil {
		t.Fatal(err)
	}
	insert := func(kinds ...river.JobArgs) (alone, together error) {
		ctx := pgtest.Soon(t)
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		params := make([]river.InsertManyParams, len(kinds))
		for n, args := range kinds {
			params[n] = river.InsertManyParams{Args: args}
			if alone == nil {
				alone = inserter.InsertTx(ctx, tx, args, nil)
			}
		}
		return alone, inserter.InsertManyTx(ctx, tx, params)
	}
	inserter.Enqueues(otherArgs{})
	if alone, together := insert(otherArgs{}, probeArgs{}); alone != nil || together != nil {
		t.Errorf("before New: %v, %v; want every kind taken", alone, together)
	}
	works := []Job{{Worker: Register(&otherWorker{})}, {Worker: Register(&probeWorker{work: func(context.Context, *river.Job[probeArgs]) error { return nil }})}}
	if _, err := New(pool, runnerConfig(), works, inserter); err != nil {
		t.Fatal(err)
	}
	inserter.Enqueues(probeArgs{})
	if alone, together := insert(otherArgs{}); alone != nil || together != nil {
		t.Errorf("a kind said: %v, %v; want it taken", alone, together)
	}
	alone, together := insert(otherArgs{}, probeArgs{})
	for how, err := range map[string]error{"alone": alone, "among others": together} {
		if err == nil || !strings.Contains(err.Error(), "jobs_test.probe") {
			t.Errorf("a kind not said, %s: %v; want it refused by its name", how, err)
		}
	}
}
