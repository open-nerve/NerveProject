package riveradapter

import (
	"context"
	"encoding/json"
	"math/rand/v2"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// deliverTimeout bounds an attempt (M8 P2c spec §2.10): the POST's 10 s,
// and the recheck's, the render's and the log's short transactions.
const deliverTimeout = 30 * time.Second

// DeliverUseCase keeps River out of the application layer.
type DeliverUseCase interface {
	Execute(ctx context.Context, a app.Attempt) (app.Outcome, error)
}

// DeliverWorker makes an attempt of the delivery its job carries and tells
// River how it ended (M8 P2c spec §2.10): completed, retried after the
// configured delays (webhook.retry_delays, NextRetry) until its last
// attempt, cancelled when its address was blocked, or snoozed, which is no
// attempt, when its places were taken, backing off by the snoozes River
// counted in its metadata (re-106 I2 (b)).
type DeliverWorker struct {
	river.WorkerDefaults[DeliverArgs]
	uc     DeliverUseCase
	delays []time.Duration
}

// NewDeliverWorker makes the attempts with uc, retrying after delays.
func NewDeliverWorker(uc DeliverUseCase, delays []time.Duration) *DeliverWorker {
	return &DeliverWorker{uc: uc, delays: delays}
}

func (w *DeliverWorker) Work(ctx context.Context, job *river.Job[DeliverArgs]) error {
	outcome, err := w.uc.Execute(ctx, app.Attempt{Delivery: job.Args.delivery(), Number: job.Attempt, MaxAttempts: job.MaxAttempts})
	switch outcome {
	case app.Later:
		return river.JobSnooze(domain.SnoozeDelay(snoozes(job.Metadata), rand.Float64()))
	case app.Stop:
		return river.JobCancel(err)
	}
	return err
}

// NextRetry is when the attempt after the job's failed one is made: after
// the configured delay that follows it, give or take 10%
// (domain.RetryDelay), on the runtime clock (M8 P2c spec R17). Past the
// delays, as when the config was shortened since the job was enqueued,
// the last; never a panic, as River calls it outside its recover (re-106
// m3).
func (w *DeliverWorker) NextRetry(job *river.Job[DeliverArgs]) time.Time {
	return time.Now().Add(domain.RetryDelay(w.delays, job.Attempt, func() float64 { return 2*rand.Float64() - 1 }))
}

func (w *DeliverWorker) Timeout(*river.Job[DeliverArgs]) time.Duration {
	return deliverTimeout
}

// DeliverJob declares the worker of the deliveries' attempts.
func DeliverJob(uc DeliverUseCase, delays []time.Duration) jobs.Job {
	return jobs.Job{Worker: jobs.Register(NewDeliverWorker(uc, delays))}
}

// delivery is the delivery a carries, as the subscriber enqueued it
// (deliverArgs).
func (a DeliverArgs) delivery() app.Delivery {
	return app.Delivery{ID: a.DeliveryID, WebhookID: a.WebhookID, Event: domain.External{ID: a.EventID, Type: a.Type, OccurredAt: a.OccurredAt,
		WorkspaceID: a.WorkspaceID, ActorID: a.ActorID, Resource: domain.Resource{Kind: a.ResourceKind, ID: a.ResourceID}, Changes: a.Changes}}
}

// snoozes is how many times River snoozed a job already, as it counts them
// in its metadata's "snoozes" (river@v0.47.0/internal/jobexecutor/
// job_executor.go:394-402); none when it says nothing of them.
func snoozes(metadata []byte) int {
	var counted struct {
		Snoozes int `json:"snoozes"`
	}
	if json.Unmarshal(metadata, &counted) != nil {
		return 0
	}
	return counted.Snoozes
}
