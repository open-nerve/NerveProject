package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// eagerWorker is a probeWorker whose failed job is tried again almost at
// once, where River's own waits start at a second and grow.
type eagerWorker struct{ probeWorker }

func (*eagerWorker) NextRetry(*river.Job[probeArgs]) time.Time {
	return time.Now().Add(20 * time.Millisecond)
}

// failureLine is a line the runner logs of a failed attempt.
type failureLine struct {
	Level       string `json:"level"`
	Msg         string `json:"msg"`
	Kind        string `json:"kind"`
	JobID       int64  `json:"job_id"`
	Attempt     int    `json:"attempt"`
	MaxAttempts int    `json:"max_attempts"`
	Error       string `json:"error"`
	Stack       string `json:"stack"`
}

// failureLines are the lines of logs, JSON, that tell of a failed attempt.
func failureLines(t *testing.T, logs *logBuffer) []failureLine {
	t.Helper()
	var lines []failureLine
	for line := range strings.Lines(logs.String()) {
		var l failureLine
		if err := json.Unmarshal([]byte(line), &l); err != nil {
			t.Fatalf("log line %q: %v", line, err)
		}
		if strings.HasPrefix(l.Msg, "job failed") || strings.HasPrefix(l.Msg, "job panicked") {
			lines = append(lines, l)
		}
	}
	return lines
}

// probeRun is a client on a database of its own that works one probe job.
type probeRun struct {
	pool   *pgxpool.Pool
	runner *Runner
	logs   *logBuffer
	id     int64
}

// runProbe starts a client whose worker runs work, with one job of
// maxAttempts to do.
func runProbe(t *testing.T, maxAttempts int, work func(context.Context, *river.Job[probeArgs]) error) probeRun {
	t.Helper()
	p := probeRun{pool: newPool(t, pgtest.NewDatabase(t)), logs: &logBuffer{}}
	cfg := runnerConfig()
	cfg.ShutdownTimeout = 100 * time.Millisecond
	cfg.Logger = slog.New(slog.NewJSONHandler(p.logs, nil))
	var err error
	if p.runner, err = New(p.pool, cfg, []Job{{Worker: Register(&eagerWorker{probeWorker{work: work}})}}, []string{"jobs_test.probe"}); err != nil {
		t.Fatal(err)
	}
	inserted, err := p.runner.client.(*river.Client[pgx.Tx]).Insert(context.Background(), probeArgs{}, &river.InsertOpts{MaxAttempts: maxAttempts})
	if err != nil {
		t.Fatal(err)
	}
	p.id = inserted.Job.ID
	start(t, p.runner, context.Background())
	return p
}

// stop stops the client and fails the test unless it stops cleanly.
func (p probeRun) stop(t *testing.T) {
	t.Helper()
	if err := stop(t, p.runner, context.Background(), 5*time.Second); err != nil {
		t.Fatalf("Stop() = %v", err)
	}
}

// jobRow is what River keeps of a job.
type jobRow struct {
	State   string
	Attempt int
	Errors  int
}

// row is what River keeps of the probe job now.
func (p probeRun) row(t *testing.T) jobRow {
	t.Helper()
	var r jobRow
	if err := p.pool.QueryRow(pgtest.Soon(t), "SELECT state, attempt, coalesce(cardinality(errors), 0) FROM river_job WHERE id = $1", p.id).
		Scan(&r.State, &r.Attempt, &r.Errors); err != nil {
		t.Fatal(err)
	}
	return r
}

// await waits until River has put the probe job in state.
func (p probeRun) await(t *testing.T, state string) jobRow {
	t.Helper()
	for deadline := time.Now().Add(15 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		r := p.row(t)
		if r.State == state {
			return r
		}
		if time.Now().After(deadline) {
			t.Fatalf("the job is %+v, want it %s; logs:\n%s", r, state, p.logs.String())
		}
	}
}

// Every failed attempt is a line at nerve's level, where River's own are at
// INFO: a warning while the job is tried again, an error at the attempt that
// was its last, each with the job, which attempt it was of how many, and the
// whole error.
func TestAFailedAttemptIsLogged(t *testing.T) {
	t.Parallel()
	p := runProbe(t, 3, func(_ context.Context, job *river.Job[probeArgs]) error {
		return fmt.Errorf("attempt %d: %w", job.Attempt, errors.New("the probe failed"))
	})
	row := p.await(t, "discarded")
	p.stop(t)
	if want := (jobRow{"discarded", 3, 3}); row != want {
		t.Errorf("the job is %+v, want %+v", row, want)
	}
	want := []failureLine{
		{Level: "WARN", Msg: "job failed; trying again", Attempt: 1, Error: "attempt 1: the probe failed"},
		{Level: "WARN", Msg: "job failed; trying again", Attempt: 2, Error: "attempt 2: the probe failed"},
		{Level: "ERROR", Msg: "job failed; given up", Attempt: 3, Error: "attempt 3: the probe failed"},
	}
	for i := range want {
		want[i].Kind, want[i].JobID, want[i].MaxAttempts = "jobs_test.probe", p.id, 3
	}
	if got := failureLines(t, p.logs); !slices.Equal(got, want) {
		t.Errorf("logged %+v\nwant   %+v", got, want)
	}
}

// panickingProbe is a function of its own to be found in a stack.
func panickingProbe() { panic("the probe panicked") }

// River logs a panic itself, with the job and the value, but not which
// attempt it was, whether the job is given up, or where it panicked: the
// line beside River's tells those.
func TestAPanicIsLoggedWithItsStack(t *testing.T) {
	t.Parallel()
	p := runProbe(t, 2, func(context.Context, *river.Job[probeArgs]) error {
		panickingProbe()
		return nil
	})
	p.await(t, "discarded")
	p.stop(t)
	got := failureLines(t, p.logs)
	for i := range got {
		if !strings.Contains(got[i].Stack, "jobs.panickingProbe") {
			t.Errorf("line %d has the stack %q, want the function that panicked in it", i, got[i].Stack)
		}
		got[i].Stack = ""
	}
	want := []failureLine{
		{Level: "WARN", Msg: "job panicked; trying again", Kind: "jobs_test.probe", JobID: p.id, Attempt: 1, MaxAttempts: 2},
		{Level: "ERROR", Msg: "job panicked; given up", Kind: "jobs_test.probe", JobID: p.id, Attempt: 2, MaxAttempts: 2},
	}
	if !slices.Equal(got, want) {
		t.Errorf("logged %+v\nwant   %+v", got, want)
	}
	// River v0.47.0's line; on a River upgrade, check here that the value is
	// still logged.
	if !strings.Contains(p.logs.String(), `"panic_val":"the probe panicked"`) {
		t.Errorf("River logs no panic value any more:\n%s", p.logs.String())
	}
}

// A job that the shutdown cut short has not failed: nothing says it has, and
// River puts it back with its attempt, its only one here, to run at the next
// start.
func TestAJobCutShortByTheShutdownHasNotFailed(t *testing.T) {
	t.Parallel()
	running := make(chan struct{}, 1)
	p := runProbe(t, 1, func(ctx context.Context, _ *river.Job[probeArgs]) error {
		running <- struct{}{}
		<-ctx.Done()
		return fmt.Errorf("read the rows: %w", ctx.Err())
	})
	receive(t, running, 15*time.Second, "running job")
	p.stop(t)
	if got, want := p.row(t), (jobRow{"available", 0, 0}); got != want {
		t.Errorf("the job is %+v, want %+v", got, want)
	}
	if got := failureLines(t, p.logs); len(got) != 0 {
		t.Errorf("logged %+v, want no failure", got)
	}
}

// A snooze, by which a job goes on past its budget, costs it no attempt and
// is no failure: a job that may be tried once snoozes as often as it needs,
// each run its first attempt, and its first error is its last.
func TestASnoozeCostsNoAttempt(t *testing.T) {
	t.Parallel()
	attempts := make(chan int, 10)
	p := runProbe(t, 1, func(_ context.Context, job *river.Job[probeArgs]) error {
		attempts <- job.Attempt
		if len(attempts) <= 3 {
			return river.JobSnooze(0)
		}
		return errors.New("the probe failed")
	})
	row := p.await(t, "discarded")
	p.stop(t)
	close(attempts)
	var ran []int
	for attempt := range attempts {
		ran = append(ran, attempt)
	}
	if want := (jobRow{"discarded", 1, 1}); row != want || !slices.Equal(ran, []int{1, 1, 1, 1}) {
		t.Errorf("the job is %+v after attempts %v, want %+v after three snoozes and an error, each the first attempt", row, ran, want)
	}
	if got := failureLines(t, p.logs); len(got) != 1 || got[0].Msg != "job failed; given up" {
		t.Errorf("logged %+v, want the error alone, given up", got)
	}
}
