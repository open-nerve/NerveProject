package rowdeletion

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/riverqueue/river"
)

// Args are the arguments of a module's deletion jobs, of a type and a kind of
// the module's own: "<module>.delete_rows".
type Args interface {
	river.JobArgs
	Deletion() Deletion
}

const (
	// grace is what a run may take past its budget: the batch it is in.
	grace = 5 * time.Second
	// heldFor is how long a held deletion waits before it asks again.
	heldFor = 500 * time.Millisecond
)

// Worker works a module's deletion jobs with Runner and the module's Steps.
type Worker[T Args] struct {
	river.WorkerDefaults[T]
	Runner *Runner
	Steps  Steps
	// Hold tells whether the deletion of parent's rows must wait yet for
	// something else to be over; enqueued is when its job was inserted. A wait
	// costs the job no attempt, so Hold itself has to end one that lasts too
	// long, with an error. Nil for a module whose rows wait for nothing.
	Hold func(ctx context.Context, parent uuid.UUID, enqueued time.Time) (bool, error)
}

// Work runs the job's deletion once, and logs how many rows the run deleted:
// one that failed or that its budget ended too, so that the lines of a job add
// up to what it deleted. An error is River's to retry; a run that its budget
// ended, or that is held, goes on in the same attempt.
func (w *Worker[T]) Work(ctx context.Context, job *river.Job[T]) error {
	d := job.Args.Deletion()
	if w.Hold != nil {
		held, err := w.Hold(ctx, d.Parent, job.CreatedAt)
		if err != nil {
			return err
		}
		if held {
			return river.JobSnooze(heldFor)
		}
	}
	result, err := w.Runner.Run(ctx, w.Steps[d.Scope], d)
	w.Runner.logger.InfoContext(ctx, "rows deleted", slog.String("kind", job.Args.Kind()), slog.Int64("job_id", job.ID),
		slog.String("scope", d.Scope), slog.String("parent_id", d.Parent.String()), slog.Int("rows", result.Deleted), slog.Bool("complete", result.Complete))
	if err != nil {
		return err
	}
	if !result.Complete {
		return river.JobSnooze(0)
	}
	return nil
}

// Timeout is the longest a run may take.
func (w *Worker[T]) Timeout(*river.Job[T]) time.Duration { return w.Runner.budget + grace }

// Inserter inserts jobs at once in the transaction ctx carries.
type Inserter interface {
	// Enqueues says, while the program is put together, that jobs of args'
	// kind will be inserted.
	Enqueues(args river.JobArgs)
	InsertManyTx(ctx context.Context, params []river.InsertManyParams) error
}

// Enqueue is the insert of a module's deletion jobs, T: a job for each of
// args, all at once, in the transaction ctx carries, which is the parents'
// deletion's, on River's default queue, with its attempts. None for none,
// which River's batch insert would refuse.
func Enqueue[T Args](inserter Inserter) func(ctx context.Context, args []T) error {
	var kind T
	inserter.Enqueues(kind)
	return func(ctx context.Context, args []T) error {
		if len(args) == 0 {
			return nil
		}
		params := make([]river.InsertManyParams, len(args))
		for n, a := range args {
			params[n] = river.InsertManyParams{Args: a, InsertOpts: &river.InsertOpts{Queue: river.QueueDefault}}
		}
		return inserter.InsertManyTx(ctx, params)
	}
}
