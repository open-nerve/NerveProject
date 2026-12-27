package riveradapter

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/riverqueue/river"
)

type freezeCall struct {
	ctx context.Context
	err error
}

func (f *freezeCall) Execute(ctx context.Context) (int, error) { f.ctx = ctx; return 2, f.err }

// The worker runs the use case on its context, for a quarter of an hour at
// most, five seconds before its timeout, at which River cuts the job and from
// which on takes one still there for stuck; it fails with the use case's
// error, kept whole. The job is planning.freeze_cycles, at its interval, also
// when the server starts (M6 P4 spec 2.5), each run tried once.
func TestFreezeCyclesWorkerAndSchedule(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	boom := errors.New("lock failed")
	uc := &freezeCall{err: boom}
	worker := NewFreezeCyclesWorker(uc)
	before := time.Now()
	if err := worker.Work(ctx, &river.Job[FreezeCyclesArgs]{}); err != boom || uc.ctx.Err() != context.Canceled {
		t.Fatalf("worker err=%v context=%v", err, uc.ctx.Err())
	}
	if deadline, ok := uc.ctx.Deadline(); !ok || deadline.After(time.Now().Add(15*time.Minute)) || deadline.Before(before.Add(15*time.Minute)) {
		t.Fatalf("the run's deadline is %v, %v; want 15m from its beginning", deadline, ok)
	}
	if got := worker.Timeout(&river.Job[FreezeCyclesArgs]{}); got != 15*time.Minute+5*time.Second {
		t.Fatalf("timeout %s; want 15m5s", got)
	}
	job := FreezeCyclesJob(uc, 2*time.Second)
	if job.Worker == nil || job.Periodic == nil || job.Periodic.Args.Kind() != "planning.freeze_cycles" || job.Periodic.Interval != 2*time.Second ||
		job.Periodic.ID != "planning.freeze_cycles" || !job.Periodic.RunOnStart || job.Periodic.MaxAttempts != 1 {
		t.Fatalf("job = %+v", job)
	}
}
