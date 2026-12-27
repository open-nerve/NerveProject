package riveradapter_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/riverqueue/river"

	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
)

type archiveCall struct {
	ctx context.Context
	err error
}

func (a *archiveCall) Execute(ctx context.Context) (int, error) { a.ctx = ctx; return 3, a.err }

// checkRunEndsByItself checks the context of a run that began after before: it
// is the caller's, cancelled here, and ends a quarter of an hour after the
// run's beginning, five seconds before the worker's timeout. From the timeout
// on, River takes a job still running for stuck and gives it to another.
func checkRunEndsByItself(t *testing.T, ctx context.Context, before time.Time, timeout time.Duration) {
	t.Helper()
	deadline, ok := ctx.Deadline()
	if !ok || deadline.After(time.Now().Add(15*time.Minute)) || deadline.Before(before.Add(15*time.Minute)) || timeout != 15*time.Minute+5*time.Second {
		t.Fatalf("the run's deadline is %v, %v, its timeout %s; want 15m from its beginning, and 5s more", deadline, ok, timeout)
	}
	if ctx.Err() != context.Canceled {
		t.Fatalf("the run's context: %v; want the caller's cancellation", ctx.Err())
	}
}

func TestAutoArchiveWorkerPreservesContextAndFailure(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	boom := errors.New("lock failed")
	uc := &archiveCall{err: boom}
	worker := riveradapter.NewAutoArchiveWorker(uc)
	before := time.Now()
	if err := worker.Work(ctx, &river.Job[riveradapter.AutoArchiveArgs]{}); err != boom {
		t.Fatalf("worker err=%v", err)
	}
	checkRunEndsByItself(t, uc.ctx, before, worker.Timeout(&river.Job[riveradapter.AutoArchiveArgs]{}))
	job := riveradapter.AutoArchiveJob(uc, 2*time.Second)
	if job.Worker == nil || job.Periodic.Args.Kind() != "issue.auto_archive" || job.Periodic.Interval != 2*time.Second || job.Periodic.ID != "issue.auto_archive" || !job.Periodic.RunOnStart || job.Periodic.MaxAttempts != 5 {
		t.Fatalf("job = %+v", job)
	}
}
