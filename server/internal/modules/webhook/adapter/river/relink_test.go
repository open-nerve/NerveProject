package riveradapter

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/riverqueue/river"
)

type relinkCall struct {
	ctx context.Context
	err error
}

func (r *relinkCall) Execute(ctx context.Context) error { r.ctx = ctx; return r.err }

// The relink's worker runs the use case on its context and fails with its error, kept whole for River's retry, within
// 30 seconds (M8 P2d spec §2.6). The job is webhook.relink, of no arguments ({} as River stores them), on the periodic
// queue, at the interval it is given (webhook.relink_interval) and when the server starts; its schedule's id is its
// kind (M8 P2d spec R11), as every periodic job's here.
func TestTheRelinkWorkerAndSchedule(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	boom := errors.New("relink failed")
	uc := &relinkCall{err: boom}
	worker := newRelinkWorker(uc)
	if err := worker.Work(ctx, &river.Job[RelinkArgs]{}); err != boom || uc.ctx != ctx {
		t.Fatalf("worker err=%v context=%v", err, uc.ctx)
	}
	if got := worker.Timeout(&river.Job[RelinkArgs]{}); got != 30*time.Second {
		t.Fatalf("timeout %s; want 30s", got)
	}
	job := RelinkJob(uc, 7*time.Second)
	if job.Worker == nil || job.Periodic == nil || job.Periodic.Args.Kind() != "webhook.relink" || job.Periodic.Interval != 7*time.Second ||
		job.Periodic.ID != "webhook.relink" || !job.Periodic.RunOnStart || job.Periodic.InsertOpts == nil ||
		!reflect.DeepEqual(*job.Periodic.InsertOpts, river.InsertOpts{Queue: "periodic"}) {
		t.Fatalf("job = %+v; want webhook.relink on the periodic queue, at start and every 7s", job)
	}
	if raw, err := json.Marshal(job.Periodic.Args); err != nil || string(raw) != "{}" {
		t.Fatalf("args = %s, %v; want {}", raw, err)
	}
}
