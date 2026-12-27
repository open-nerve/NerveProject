package jobs

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// runsOf are what River keeps of the jobs of kind, in the order they were
// inserted.
func runsOf(t *testing.T, pool *pgxpool.Pool, kind string) []jobRow {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), "SELECT state, attempt, coalesce(cardinality(errors), 0) FROM river_job WHERE kind = $1 ORDER BY id", kind)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var runs []jobRow
	for rows.Next() {
		var r jobRow
		if err := rows.Scan(&r.State, &r.Attempt, &r.Errors); err != nil {
			t.Fatal(err)
		}
		runs = append(runs, r)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return runs
}

// A periodic job that fails every time is given up after the attempts its
// schedule gives it, and comes again at its next interval all the same, as
// if nothing had been before it.
func TestAPeriodicJobThatKeepsFailingComesAgain(t *testing.T) {
	t.Parallel()
	pool := newPool(t, pgtest.NewDatabase(t))
	failing := Job{
		Worker:   Register(&eagerWorker{probeWorker{work: func(context.Context, *river.Job[probeArgs]) error { return errors.New("the probe failed") }}}),
		Periodic: &PeriodicSpec{Args: probeArgs{}, Interval: time.Second, ID: "jobs_test.probe", RunOnStart: true, MaxAttempts: 2},
	}
	r, err := New(pool, runnerConfig(), []Job{failing}, river.NewWorkers())
	if err != nil {
		t.Fatal(err)
	}
	start(t, r, context.Background())
	t.Cleanup(func() {
		if err := stop(t, r, context.Background(), 5*time.Second); err != nil {
			t.Error(err)
		}
	})
	givenUp := jobRow{"discarded", 2, 2}
	for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		runs := runsOf(t, pool, "jobs_test.probe")
		if len(runs) >= 3 && slices.Equal(runs[:3], []jobRow{givenUp, givenUp, givenUp}) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("the runs are %+v, want three given up, each after its two attempts", runs)
		}
	}
}

// runsAfterFourIntervals runs job, a probe every second, in a queue with
// workers to spare, and answers its runs once four intervals have come, which
// another kind's runs count. job goes on running until the test ends.
func runsAfterFourIntervals(t *testing.T, job Job) []jobRow {
	t.Helper()
	pool := newPool(t, pgtest.NewDatabase(t))
	other := Job{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, Interval: time.Second, ID: "jobs_test.other", RunOnStart: true, MaxAttempts: 1}}
	cfg := runnerConfig()
	cfg.Queues[PeriodicQueue] = 5
	cfg.Logger = slog.New(slog.DiscardHandler)
	r, err := New(pool, cfg, []Job{job, other}, river.NewWorkers())
	if err != nil {
		t.Fatal(err)
	}
	start(t, r, context.Background())
	t.Cleanup(func() {
		if err := stop(t, r, context.Background(), 5*time.Second); err != nil {
			t.Error(err)
		}
	})
	for deadline := time.Now().Add(20 * time.Second); len(runsOf(t, pool, "jobs_test.other")) < 4; time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("four intervals did not come")
		}
	}
	return runsOf(t, pool, "jobs_test.probe")
}

// A periodic job does not run beside itself: while a run is not over, the
// intervals that come insert no other, however many there are and however
// many workers the queue has. The schedule says nothing of it. The one after
// that comes once the run is over.
func TestAPeriodicJobDoesNotOverlapItself(t *testing.T) {
	t.Parallel()
	running, release := make(chan struct{}, 10), make(chan struct{})
	runs := runsAfterFourIntervals(t, probeJob(time.Second, func(ctx context.Context, _ *river.Job[probeArgs]) error {
		running <- struct{}{}
		select {
		case <-release:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}))
	if !slices.Equal(runs, []jobRow{{"running", 1, 0}}) {
		t.Errorf("after four intervals the runs are %+v, want the first one alone, running", runs)
	}
	receive(t, running, time.Second, "first run")
	close(release)
	receive(t, running, 10*time.Second, "run after the first was over")
}

// anHourLater is a probeWorker whose failed job is tried again in an hour.
type anHourLater struct{ probeWorker }

func (*anHourLater) NextRetry(*river.Job[probeArgs]) time.Time { return time.Now().Add(time.Hour) }

// Nor is a run over that has failed and waits to be tried again: the
// intervals that come meanwhile insert no other, or a job that keeps failing
// would pile up, one more waiting at each.
func TestAPeriodicJobToBeTriedAgainKeepsTheNextOut(t *testing.T) {
	t.Parallel()
	runs := runsAfterFourIntervals(t, Job{
		Worker:   Register(&anHourLater{probeWorker{work: func(context.Context, *river.Job[probeArgs]) error { return errors.New("the probe failed") }}}),
		Periodic: &PeriodicSpec{Args: probeArgs{}, Interval: time.Second, ID: "jobs_test.probe", RunOnStart: true, MaxAttempts: 2},
	})
	if !slices.Equal(runs, []jobRow{{"retryable", 1, 1}}) {
		t.Errorf("after four intervals the runs are %+v, want the first one alone, to be tried again", runs)
	}
}
