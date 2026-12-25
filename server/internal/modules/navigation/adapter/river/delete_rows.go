package riveradapter

import (
	"context"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// DeleteRowsKind identifies the request-driven deletion of the views, the
// favorites and the recent visits of a deleted project, or of a deleted
// workspace's own.
const DeleteRowsKind = "navigation.delete_rows"

// DeleteRowsArgs keeps the scope, the parent and the deletion's moment and
// actor across retries.
type DeleteRowsArgs struct {
	Scope app.DeletionScope `json:"scope"`
	ID    uuid.UUID         `json:"id"`
	At    time.Time         `json:"at"`
	By    uuid.UUID         `json:"by"`
}

func (DeleteRowsArgs) Kind() string { return DeleteRowsKind }

// InsertOpts leaves MaxAttempts unset to keep River's default of 25.
func (DeleteRowsArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: river.QueueDefault}
}

// DeleteRowsUseCase keeps River out of the application layer.
type DeleteRowsUseCase interface {
	Execute(ctx context.Context, scope app.DeletionScope, id uuid.UUID, at time.Time, by uuid.UUID) (app.DeleteRowsResult, error)
}

// DeleteRowsWorker snoozes at the budget; its error makes River retry the job.
type DeleteRowsWorker struct {
	river.WorkerDefaults[DeleteRowsArgs]
	uc     DeleteRowsUseCase
	budget time.Duration
}

func NewDeleteRowsWorker(uc DeleteRowsUseCase, budget time.Duration) *DeleteRowsWorker {
	return &DeleteRowsWorker{uc: uc, budget: budget}
}

func (w *DeleteRowsWorker) Work(ctx context.Context, job *river.Job[DeleteRowsArgs]) error {
	a := job.Args
	result, err := w.uc.Execute(ctx, a.Scope, a.ID, a.At, a.By)
	if err != nil {
		return err
	}
	if !result.Complete {
		return river.JobSnooze(0)
	}
	return nil
}

func (w *DeleteRowsWorker) Timeout(*river.Job[DeleteRowsArgs]) time.Duration {
	return w.budget + 5*time.Second
}

// DeleteRowsJob declares the request-driven worker.
func DeleteRowsJob(uc DeleteRowsUseCase, budget time.Duration) jobs.Job {
	return jobs.Job{Worker: jobs.Register(NewDeleteRowsWorker(uc, budget))}
}
