package riveradapter

import (
	"context"
	"fmt"
	"math/rand/v2"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// The drain's timings with River (M8 P2d spec §2.8, R3, R5, R12): a step has drainTimeout, its 2 s slice, an attempt's
// 10 s POST past it, and the transactions and the fence around it; a chain refused its workspace's slot snoozes about
// laterWorkspace, one refused the slow chains' about laterSlow, each plus up to snoozeJitter; a job whose step failed
// is tried again after 2^(attempt − 1) seconds, at most retryCap.
const (
	drainTimeout   = 30 * time.Second
	laterWorkspace = time.Second
	laterSlow      = 30 * time.Second
	snoozeJitter   = 0.2
	retryCap       = 10 * time.Second
)

// DrainUseCase is the step the worker runs: app.Drain. It keeps River out of the application layer.
type DrainUseCase interface {
	Work(ctx context.Context, webhookID, workspaceID, chainID uuid.UUID) (app.DrainOutcome, error)
}

// DrainWorker makes a step of the chain its job carries and tells River how it ended (M8 P2d spec §2.8): DrainMore
// snoozes the job for no time, so that it waits behind the chains due before it (R3); DrainLaterWorkspace and
// DrainLaterSlow snooze it about a second and about 30 seconds (R5), none of which is an attempt; DrainDone completes
// it. A step's error is River's as it came, which retries the job (NextRetry).
type DrainWorker struct {
	river.WorkerDefaults[DrainArgs]
	uc DrainUseCase
}

// NewDrainWorker makes the steps with uc.
func NewDrainWorker(uc DrainUseCase) *DrainWorker {
	return &DrainWorker{uc: uc}
}

func (w *DrainWorker) Work(ctx context.Context, job *river.Job[DrainArgs]) error {
	outcome, err := w.uc.Work(ctx, job.Args.WebhookID, job.Args.WorkspaceID, job.Args.ChainID)
	switch {
	case err != nil:
		return err
	case outcome == app.DrainMore:
		return river.JobSnooze(0)
	case outcome == app.DrainLaterWorkspace:
		return river.JobSnooze(jittered(laterWorkspace))
	case outcome == app.DrainLaterSlow:
		return river.JobSnooze(jittered(laterSlow))
	case outcome == app.DrainDone:
		return nil
	}
	return fmt.Errorf("the drain ended a step with an outcome %d its worker does not know", outcome)
}

// NextRetry is when a job whose step failed is tried again: after 2^(attempt − 1) seconds, at most retryCap, attempt
// the job's errors so far, which a snooze does not clear (R12); none counted, a second. The doubling stops at the
// cap, so no count overflows and it never panics, as River calls it outside its recover.
func (w *DrainWorker) NextRetry(job *river.Job[DrainArgs]) time.Time {
	delay := time.Second
	for n := 1; n < job.Attempt && delay < retryCap; n++ {
		delay *= 2
	}
	return time.Now().Add(min(delay, retryCap))
}

// Timeout is drainTimeout.
func (w *DrainWorker) Timeout(*river.Job[DrainArgs]) time.Duration {
	return drainTimeout
}

// DrainJob declares the worker of the chains' drains, in the webhook queue (DrainArgs).
func DrainJob(uc DrainUseCase) jobs.Job {
	return jobs.Job{Worker: jobs.Register(NewDrainWorker(uc))}
}

// jittered is d plus up to snoozeJitter of it, so that refused chains do not come back all at once.
func jittered(d time.Duration) time.Duration {
	return time.Duration(float64(d) * (1 + snoozeJitter*rand.Float64())) //nolint:gosec // spreads retries out, keeps no secret
}
