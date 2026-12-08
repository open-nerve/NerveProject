package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// expireLogsKind is the kind of the job that deletes the logs past their
// retention, and the id of its schedule (M8 design 4.3, M8 P2c spec §2.7,
// R16): publishSnapshot tells a periodic job by it.
const expireLogsKind = "cleanup.expire_logs"

// logExpirer deletes, in one statement committed on its own, at most batch
// of a module's log rows created before before, and answers how many:
// webhook.Provided's Logs and audit.Provided's.
type logExpirer interface {
	ExpireLogs(ctx context.Context, before time.Time, batch int) (int, error)
}

// expiringLogs are a module's logs and how long they are kept: the
// webhook module's delivery log, webhook.log_retention, and the audit
// module's call log, audit.retention.
type expiringLogs struct {
	name      string
	logs      logExpirer
	retention time.Duration
}

// expireLogs is a run of cleanup.expire_logs (M8 design 4.3, M8 P2c spec
// §2.7, R16): it deletes the modules' log rows past their retention, a
// batch at a time (cleanup.expire_logs_batch), within a budget
// (cleanup.expire_logs_budget). The rows' moments are the business
// clock's, so is the bound; the budget is the runtime clock's.
type expireLogs struct {
	modules    []expiringLogs
	clock      interface{ Now() time.Time }
	runtimeNow func() time.Time
	batch      int
	budget     time.Duration
}

func newExpireLogs(modules []expiringLogs, clock interface{ Now() time.Time }, runtimeNow func() time.Time, batch int,
	budget time.Duration) *expireLogs {
	return &expireLogs{modules: slices.Clone(modules), clock: clock, runtimeNow: runtimeNow, batch: batch, budget: budget}
}

// Execute deletes, module by module in their order, each one's rows created
// before the business clock's now, read once, less its retention: batch
// after batch until one comes short of its size, its share of the budget is
// used up or the budget is, and the next run deletes on. It answers how
// many rows it deleted. A module whose batch fails is done for this run:
// its error is kept, the next module goes on, and the errors come back
// joined at the end, failing the job (M8 P3a whole-branch review,
// observation 3). The job is tried once (expireLogsJob): a run that failed
// is discarded and the next interval's runs as planned, so a module that
// keeps failing slows no other's expiry (M8 P3a limited review, minor 3; M8
// P3b spec §2.2, R11). River's table shows every failure but that of a run
// a shutdown cut short, which River puts back to run again: it shows at the
// next start.
//
// Each module has a share of the budget (M8 P3a spec §2.8, R8), so that one
// with many rows to delete leaves the others time: the share ends at the
// runtime clock's latest reading plus what is left of the budget after it,
// divided by the modules not done yet, this one among them. The first
// module's reading is the one before the modules, a later one's the last
// its predecessor took, before a batch: no reading is taken for a share, so
// a run of one module reads the clock as it did before shares were, and
// what a module leaves of its share flows to those after it. A share is
// soft, looked at before each batch as the budget is: a batch past it
// finishes, and the modules after it have that much less. The budget alone
// is hard: a batch its end cuts rolls back and ends the run. With two
// modules the second's share always ends at the budget's end; a third
// module would need this rule looked at again (re-110 o3), as a first one
// ending on a short batch that took long could leave the second no batch,
// its share reckoned from the reading before that batch.
func (e *expireLogs) Execute(ctx context.Context) (int, error) {
	now := e.clock.Now()
	read := e.runtimeNow()
	until := read.Add(e.budget)
	work, cancel := context.WithTimeout(ctx, e.budget)
	defer cancel()
	deleted := 0
	var errs []error
	for i, m := range e.modules {
		share := read.Add(until.Sub(read) / time.Duration(len(e.modules)-i))
		before := now.Add(-m.retention)
		for {
			read = e.runtimeNow()
			if !read.Before(until) {
				return deleted, errors.Join(errs...)
			}
			if !read.Before(share) {
				break
			}
			n, err := m.logs.ExpireLogs(work, before, e.batch)
			deleted += n
			if err != nil {
				if errors.Is(err, context.DeadlineExceeded) && work.Err() == context.DeadlineExceeded && ctx.Err() == nil {
					return deleted, errors.Join(errs...)
				}
				errs = append(errs, fmt.Errorf("expire the %s logs: %w", m.name, err))
				break
			}
			if n < e.batch {
				break
			}
		}
	}
	return deleted, errors.Join(errs...)
}

type expireLogsArgs struct{}

func (expireLogsArgs) Kind() string { return expireLogsKind }

type expireLogsWorker struct {
	river.WorkerDefaults[expireLogsArgs]
	uc     *expireLogs
	logger *slog.Logger
}

// Work runs the expiry and answers its error to River, which discards the
// job, tried once, with the error in its row; the next interval's run is
// inserted all the same (M8 P3b spec §2.2, R11). River logs a job's error
// at INFO only, so while the job's context is live, a module having failed,
// Work also logs it at ERROR, expire logs failed, with the rows deleted.
// Once the context is done no module is to blame and Work logs nothing;
// River then takes one of two paths (v0.47.0's reportError). The
// shutdown's cancel, its cause River's ErrStop, River logs at INFO and puts
// the job back to available, its attempt less one and no error kept, to
// run again at the next start; the job's own timeout is an error like any
// other, and the job is discarded with it. So a run where a module truly
// failed and a shutdown then cut short logs no ERROR and keeps no error:
// the failure shows when the run is done again at the next start.
func (w *expireLogsWorker) Work(ctx context.Context, _ *river.Job[expireLogsArgs]) error {
	deleted, err := w.uc.Execute(ctx)
	if err != nil && ctx.Err() == nil {
		w.logger.ErrorContext(ctx, "expire logs failed", slog.Int("deleted", deleted), slog.Any("error", err))
	}
	return err
}

// Timeout is the budget and 5 s, River's default minute being shorter than
// a budget may be (re-106 m18 ①).
func (w *expireLogsWorker) Timeout(*river.Job[expireLogsArgs]) time.Duration {
	return w.uc.budget + 5*time.Second
}

// expireLogsJob is the periodic expiry: when the server starts, then every
// interval (cleanup.expire_logs_interval), in the periodic queue, logging
// a module's error to logger. A run still going keeps the next one out, as
// the purge's does. Each is tried once (M8 P3b spec §2.2, R11): a failed run
// goes to discarded, a state the unique key leaves out, so the next
// interval's is inserted, where a run waiting for its retry would keep it
// out and River's backoff would space the healthy modules' expiry out to
// days.
func expireLogsJob(uc *expireLogs, interval time.Duration, logger *slog.Logger) jobs.Job {
	return jobs.Job{
		Worker: jobs.Register(&expireLogsWorker{uc: uc, logger: logger}),
		Periodic: &jobs.PeriodicSpec{
			Args: expireLogsArgs{}, ID: expireLogsKind, Interval: interval, RunOnStart: true,
			InsertOpts: &river.InsertOpts{Queue: "periodic", MaxAttempts: 1, UniqueOpts: river.UniqueOpts{ByState: []rivertype.JobState{
				rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRunning,
				rivertype.JobStateRetryable, rivertype.JobStateScheduled,
			}}},
		},
	}
}
