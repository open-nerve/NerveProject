package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// expiryFailure is a line expireLogsWorker logged of a run that failed: its
// level, the rows the run deleted and the error.
type expiryFailure struct {
	Level   string `json:"level"`
	Deleted int    `json:"deleted"`
	Error   string `json:"error"`
}

// failures are the lines of logs, JSON, whose message is expire logs failed.
func failures(t *testing.T, logs *lockedBuffer) []expiryFailure {
	t.Helper()
	var out []expiryFailure
	for line := range strings.Lines(logs.String()) {
		if !strings.Contains(line, `"msg":"expire logs failed"`) {
			continue
		}
		var f expiryFailure
		if err := json.Unmarshal([]byte(line), &f); err != nil {
			t.Fatalf("log line %q: %v", line, err)
		}
		out = append(out, f)
	}
	return out
}

// A module's error is logged at ERROR, River logging a job's error at INFO
// only (M8 P3a limited review, minor 3; M8 P3b spec §2.2, R11): Work
// answers the error to River, and logs expire logs failed with the rows
// deleted and the error. A run with no error logs nothing. A job whose
// context ends in a batch, a shutdown's cancel, answers the error and logs
// no ERROR: no module is to blame.
func TestExpireLogsWorkerLogsAModulesError(t *testing.T) {
	failed := errors.New("the first's batch failed")
	work := func(ctx context.Context, first, second *scriptedLogs) ([]expiryFailure, error) {
		var logs lockedBuffer
		w := &expireLogsWorker{uc: newExpireLogs([]expiringLogs{{"first", first, time.Hour}, {"second", second, time.Hour}}, stoppedClock{},
			stepping(time.Millisecond), 1000, time.Second), logger: slog.New(slog.NewJSONHandler(&logs, nil))}
		err := w.Work(ctx, &river.Job[expireLogsArgs]{})
		return failures(t, &logs), err
	}
	t.Run("a module failing", func(t *testing.T) {
		lines, err := work(t.Context(), &scriptedLogs{answer: func(context.Context, int) (int, error) { return 0, failed }},
			&scriptedLogs{answer: shortBatch})
		if want := []expiryFailure{{"ERROR", 500, "expire the first logs: the first's batch failed"}}; !errors.Is(err, failed) ||
			!slices.Equal(lines, want) {
			t.Errorf("Work = %v, logged %+v; want the first's error, logged %+v", err, lines, want)
		}
	})
	t.Run("both deleting", func(t *testing.T) {
		lines, err := work(t.Context(), &scriptedLogs{answer: shortBatch}, &scriptedLogs{answer: shortBatch})
		if err != nil || len(lines) != 0 {
			t.Errorf("Work = %v, logged %+v; want nil, no ERROR", err, lines)
		}
	})
	t.Run("the job's context cancelled in a batch", func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		lines, err := work(ctx, &scriptedLogs{answer: func(ctx context.Context, _ int) (int, error) {
			cancel()
			<-ctx.Done()
			return 0, ctx.Err()
		}}, &scriptedLogs{answer: shortBatch})
		if !errors.Is(err, context.Canceled) || len(lines) != 0 {
			t.Errorf("Work = %v, logged %+v; want the cancel (%v), no ERROR", err, lines, context.Canceled)
		}
	})
}

// expirerFunc is a module's logs that answer each batch as the function
// does.
type expirerFunc func(ctx context.Context, batch int) (int, error)

func (f expirerFunc) ExpireLogs(ctx context.Context, _ time.Time, batch int) (int, error) {
	return f(ctx, batch)
}

// expiryJob is a cleanup.expire_logs row of river_job: its state, attempt
// and the errors it keeps.
type expiryJob struct {
	State   string
	Attempt int
	Errors  int
}

// expiryJobs are the cleanup.expire_logs rows of river_job, in their order.
func expiryJobs(t *testing.T, pool *pgxpool.Pool) []expiryJob {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), "SELECT state, attempt, coalesce(cardinality(errors), 0) FROM river_job WHERE kind = $1 ORDER BY id",
		expireLogsKind)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []expiryJob
	for rows.Next() {
		var j expiryJob
		if err := rows.Scan(&j.State, &j.Attempt, &j.Errors); err != nil {
			t.Fatal(err)
		}
		out = append(out, j)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// The job is tried once (M8 P3b spec §2.2, R11): a run a module fails is
// discarded at once, its error in the row, and the next interval's run is
// inserted, the unique key leaving discarded out, and runs. On River: the
// job every second, the failing module's logs failing their first two
// batches and waiting for their context from the third on, by the count of
// calls and not by time, a module that fails being called once a run. Then
// a shutdown cuts the third run short: River's soft stop, 100 ms, cancels
// the job's context, the budget a minute; no ERROR more than the two runs
// that failed logged, and River puts the job back to available, its attempt
// less one and no error kept, to run again at the next start.
func TestExpireLogsJobIsDiscardedAndTheNextOneRuns(t *testing.T) {
	pool := openPool(t, pgtest.NewDatabase(t))
	var logs lockedBuffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	var calls atomic.Int32
	failing := expirerFunc(func(ctx context.Context, _ int) (int, error) {
		if calls.Add(1) <= 2 {
			return 0, errors.New("the failing module's batch failed")
		}
		<-ctx.Done()
		return 0, ctx.Err()
	})
	uc := newExpireLogs([]expiringLogs{{"failing", failing, time.Hour}, {"healthy", expirerFunc(shortBatch), time.Hour}}, stoppedClock{}, time.Now, 1000,
		time.Minute)
	r, err := jobs.New(pool, jobs.Config{Queues: map[string]int{river.QueueDefault: 1, "periodic": 1}, ShutdownTimeout: 100 * time.Millisecond,
		Logger: logger}, []jobs.Job{expireLogsJob(uc, time.Second, logger)}, nil)
	if err != nil {
		t.Fatal(err)
	}
	r.Start(t.Context())
	t.Cleanup(func() { _ = r.Stop(context.Background()) })
	await := func(what string, limit time.Duration, ready func([]expiryJob) bool) []expiryJob {
		t.Helper()
		tick := time.NewTicker(25 * time.Millisecond)
		defer tick.Stop()
		deadline := time.NewTimer(limit)
		defer deadline.Stop()
		for {
			got := expiryJobs(t, pool)
			if ready(got) {
				return got
			}
			select {
			case <-tick.C:
			case <-deadline.C:
				t.Fatalf("not within %s: %s; the jobs %+v; logs:\n%s", limit, what, got, logs.String())
			}
		}
	}
	failedRun := expiryJob{"discarded", 1, 1}

	// reached is whether the n-th job, from 1, is in state.
	reached := func(n int, state string) func([]expiryJob) bool {
		return func(j []expiryJob) bool { return len(j) >= n && j[n-1].State == state }
	}
	got := await("the first job discarded", 15*time.Second, reached(1, "discarded"))
	t.Logf("the first job discarded: %+v", got)
	if got[0] != failedRun {
		t.Fatalf("the first job %+v; want %+v", got[0], failedRun)
	}
	got = await("a second job inserted and discarded", 10*time.Second, reached(2, "discarded"))
	t.Logf("a second job discarded: %+v", got)
	if got[1] != failedRun {
		t.Fatalf("the second job %+v; want %+v", got[1], failedRun)
	}
	t.Logf("a third job running: %+v", await("a third job running", 10*time.Second, reached(3, "running")))
	logged := []expiryFailure{{"ERROR", 500, "expire the failing logs: the failing module's batch failed"}}
	logged = append(logged, logged[0])
	if lines := failures(t, &logs); !slices.Equal(lines, logged) {
		t.Fatalf("before the stop, logged %+v; want an ERROR for each job discarded, %+v", lines, logged)
	}

	if err := r.Stop(context.Background()); err != nil {
		t.Fatalf("Stop() = %v", err)
	}
	if lines := failures(t, &logs); !slices.Equal(lines, logged) {
		t.Errorf("after the stop, logged %+v; want no ERROR more than %+v", lines, logged)
	}
	got = expiryJobs(t, pool)
	t.Logf("after the stop: %+v", got)
	if want := []expiryJob{failedRun, failedRun, {"available", 0, 0}}; !slices.Equal(got, want) {
		t.Errorf("after the stop, the jobs %+v; want %+v: the one the shutdown cut short back to run at the next start", got, want)
	}
}
