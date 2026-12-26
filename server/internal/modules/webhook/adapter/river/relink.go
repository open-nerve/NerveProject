package riveradapter

import (
	"context"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// RelinkKind is the kind of the job that relinks the webhooks' chains, and the id of its schedule (M8 P2d spec §2.6,
// R11).
const RelinkKind = "webhook.relink"

// relinkTimeout is how long a run of the relink may take (M8 P2d spec §2.6): its transaction and, with deliveries off,
// its drop's 10 seconds.
const relinkTimeout = 30 * time.Second

// RelinkUseCase is the use case the job runs: app.Relink.
type RelinkUseCase interface {
	Execute(ctx context.Context) error
}

// RelinkArgs are the job's arguments: none.
type RelinkArgs struct{}

// Kind is RelinkKind.
func (RelinkArgs) Kind() string { return RelinkKind }

// relinkWorker runs the relink.
type relinkWorker struct {
	river.WorkerDefaults[RelinkArgs]
	uc RelinkUseCase
}

func newRelinkWorker(uc RelinkUseCase) *relinkWorker {
	return &relinkWorker{uc: uc}
}

// Work runs the relink; its error fails the job.
func (w *relinkWorker) Work(ctx context.Context, _ *river.Job[RelinkArgs]) error {
	return w.uc.Execute(ctx)
}

// Timeout is relinkTimeout.
func (w *relinkWorker) Timeout(*river.Job[RelinkArgs]) time.Duration {
	return relinkTimeout
}

// RelinkJob schedules the relink when the server starts, then every interval (webhook.relink_interval, M8 P2d spec
// R11), each run tried once: the next one, seconds later, finds all that a failed one left.
func RelinkJob(uc RelinkUseCase, interval time.Duration) jobs.Job {
	return jobs.Job{
		Worker:   jobs.Register(newRelinkWorker(uc)),
		Periodic: &jobs.PeriodicSpec{Args: RelinkArgs{}, Interval: interval, ID: RelinkKind, RunOnStart: true, MaxAttempts: 1},
	}
}
