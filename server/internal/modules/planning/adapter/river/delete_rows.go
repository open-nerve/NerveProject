package riveradapter

import (
	"context"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// DeleteRowsKind identifies the request-driven deletion of a deleted
// project's planning rows.
const DeleteRowsKind = "planning.delete_rows"

// DeleteRowsArgs keeps the project and the deletion's moment and actor across
// retries.
type DeleteRowsArgs struct {
	ProjectID uuid.UUID `json:"project_id"`
	At        time.Time `json:"at"`
	By        uuid.UUID `json:"by"`
}

func (DeleteRowsArgs) Kind() string { return DeleteRowsKind }

// InsertOpts leaves MaxAttempts unset to keep River's default of 25.
func (DeleteRowsArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: river.QueueDefault}
}

// DeleteRowsUseCase keeps River out of the application layer.
type DeleteRowsUseCase interface {
	Execute(context.Context, uuid.UUID, time.Time, uuid.UUID) (app.DeleteRowsResult, error)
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
	result, err := w.uc.Execute(ctx, a.ProjectID, a.At, a.By)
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
