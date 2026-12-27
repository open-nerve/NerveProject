package riveradapter

import (
	"context"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// TrimVersionsKind is the kind of the job that trims older live description versions, and
// the id of its schedule.
const TrimVersionsKind = "issue.trim_description_versions"

// trimVersionsBudget bounds a run: a transaction for each project of the
// instance, one after another. A project done stays done, so the next
// attempt passes over it quickly.
const trimVersionsBudget = 15 * time.Minute

// TrimVersionsUseCase is the use case the job runs: app.TrimVersions.
type TrimVersionsUseCase interface {
	Execute(ctx context.Context) (int, error)
}

// TrimVersionsArgs are the job's arguments: none.
type TrimVersionsArgs struct{}

// Kind is TrimVersionsKind.
func (TrimVersionsArgs) Kind() string { return TrimVersionsKind }

// TrimVersionsWorker runs description retention.
type TrimVersionsWorker struct {
	river.WorkerDefaults[TrimVersionsArgs]
	uc TrimVersionsUseCase
}

// NewTrimVersionsWorker returns the worker of uc.
func NewTrimVersionsWorker(uc TrimVersionsUseCase) *TrimVersionsWorker {
	return &TrimVersionsWorker{uc: uc}
}

// Work trims older live description versions. A failure makes River retry the job.
func (w *TrimVersionsWorker) Work(ctx context.Context, _ *river.Job[TrimVersionsArgs]) error {
	ctx, cancel := context.WithTimeout(ctx, trimVersionsBudget)
	defer cancel()
	_, err := w.uc.Execute(ctx)
	return err
}

// Timeout leaves the run, which stops at trimVersionsBudget, time to end: from the
// timeout on, River takes a job that has not for stuck and gives it to
// another.
func (w *TrimVersionsWorker) Timeout(*river.Job[TrimVersionsArgs]) time.Duration {
	return trimVersionsBudget + 5*time.Second
}

// TrimVersionsJob schedules description retention when the server starts, then every
// interval (issue.trim_versions_interval), a day by default: a run that fails does not
// wait for the next one but is tried again, five times in all, over about six minutes.
func TrimVersionsJob(uc TrimVersionsUseCase, interval time.Duration) jobs.Job {
	return jobs.Job{
		Worker:   jobs.Register(NewTrimVersionsWorker(uc)),
		Periodic: &jobs.PeriodicSpec{Args: TrimVersionsArgs{}, Interval: interval, ID: TrimVersionsKind, RunOnStart: true, MaxAttempts: 5},
	}
}
