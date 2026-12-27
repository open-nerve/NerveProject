package riveradapter_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/riverqueue/river"

	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
)

func TestTrimVersionsWorkerPreservesContextAndFailure(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	boom := errors.New("lock failed")
	uc := &archiveCall{err: boom}
	worker := riveradapter.NewTrimVersionsWorker(uc)
	before := time.Now()
	if err := worker.Work(ctx, &river.Job[riveradapter.TrimVersionsArgs]{}); err != boom {
		t.Fatalf("worker err=%v", err)
	}
	checkRunEndsByItself(t, uc.ctx, before, worker.Timeout(&river.Job[riveradapter.TrimVersionsArgs]{}))
	job := riveradapter.TrimVersionsJob(uc, 2*time.Second)
	if job.Worker == nil || job.Periodic.Args.Kind() != "issue.trim_description_versions" || job.Periodic.Interval != 2*time.Second || job.Periodic.ID != "issue.trim_description_versions" || !job.Periodic.RunOnStart || job.Periodic.MaxAttempts != 5 {
		t.Fatalf("job = %+v", job)
	}
}
