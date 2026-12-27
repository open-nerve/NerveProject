package riveradapter

import (
	"context"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// FreezeCyclesKind is the kind of the job that freezes the progress of the
// cycles that have ended, and the id of its schedule (M6 P4 spec 2.5).
const FreezeCyclesKind = "planning.freeze_cycles"

// freezeCyclesBudget bounds a run: a transaction for each project with a
// cycle that has ended, one after another. The first run of an instance that
// was down for long, or was just upgraded, has the most to do; a project done
// stays done, and the next run goes on with the rest.
const freezeCyclesBudget = 15 * time.Minute

// FreezeCyclesUseCase is the use case the job runs: app.FreezeCycles.
type FreezeCyclesUseCase interface {
	Execute(ctx context.Context) (int, error)
}

// FreezeCyclesArgs are the job's arguments: none.
type FreezeCyclesArgs struct{}

// Kind is FreezeCyclesKind.
func (FreezeCyclesArgs) Kind() string { return FreezeCyclesKind }

// FreezeCyclesWorker runs the freeze.
type FreezeCyclesWorker struct {
	river.WorkerDefaults[FreezeCyclesArgs]
	uc FreezeCyclesUseCase
}

// NewFreezeCyclesWorker returns the worker of uc.
func NewFreezeCyclesWorker(uc FreezeCyclesUseCase) *FreezeCyclesWorker {
	return &FreezeCyclesWorker{uc: uc}
}

// Work freezes the cycles that have ended. A project's failure does not stop
// the others; the failures, joined, fail the job, and the projects committed
// stay.
func (w *FreezeCyclesWorker) Work(ctx context.Context, _ *river.Job[FreezeCyclesArgs]) error {
	ctx, cancel := context.WithTimeout(ctx, freezeCyclesBudget)
	defer cancel()
	_, err := w.uc.Execute(ctx)
	return err
}

// Timeout leaves the run, which stops at freezeCyclesBudget, time to end: from the
// timeout on, River takes a job that has not for stuck and gives it to
// another.
func (w *FreezeCyclesWorker) Timeout(*river.Job[FreezeCyclesArgs]) time.Duration {
	return freezeCyclesBudget + 5*time.Second
}

// FreezeCyclesJob schedules the freeze when the server starts, then every
// interval (planning.freeze_interval), each run tried once: the cycles that a
// failed one left are the next one's.
func FreezeCyclesJob(uc FreezeCyclesUseCase, interval time.Duration) jobs.Job {
	return jobs.Job{
		Worker:   jobs.Register(NewFreezeCyclesWorker(uc)),
		Periodic: &jobs.PeriodicSpec{Args: FreezeCyclesArgs{}, Interval: interval, ID: FreezeCyclesKind, RunOnStart: true, MaxAttempts: 1},
	}
}
