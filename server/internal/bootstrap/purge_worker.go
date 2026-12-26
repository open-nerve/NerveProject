package bootstrap

import (
	"context"
	"errors"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

type purgeArgs struct{}

func (purgeArgs) Kind() string { return "cleanup.purge_deleted" }

type purgeWorker struct {
	river.WorkerDefaults[purgeArgs]
	uc *purgeDeleted
}

func (w *purgeWorker) Work(ctx context.Context, job *river.Job[purgeArgs]) error {
	previous, present, err := decodePurgeOutput(job.Metadata)
	if err != nil {
		return err
	}
	if present {
		index, err := w.uc.cursorModule(previous.Cursor)
		if err != nil {
			return err
		}
		if previous.Complete {
			if index != len(w.uc.modules)-1 {
				return errors.New("completed purge has unfinished modules")
			}
			return nil
		}
	}
	result, workErr := w.uc.Execute(ctx, previous.Cursor)
	output, err := encodePurgeOutput(result)
	if err != nil {
		return errors.Join(workErr, err)
	}
	if err := river.RecordOutput(ctx, output); err != nil {
		return errors.Join(workErr, err)
	}
	if workErr != nil {
		return workErr
	}
	if !result.Complete {
		return river.JobSnooze(0)
	}
	return nil
}

// Timeout is the budget and 5 s: a run stops by itself at its budget, and
// has the rest to give its progress back.
func (w *purgeWorker) Timeout(*river.Job[purgeArgs]) time.Duration {
	return w.uc.budget + 5*time.Second
}

// purgeJob is the periodic purge: when the server starts, then every interval
// (cleanup.purge_interval), a day by default: a run that fails does not wait
// for the next one but is tried again from its cursor, five times in all, over
// about six minutes. One given up takes its cursor with it, so one that no
// longer reads holds up nothing: the next run starts afresh.
func purgeJob(uc *purgeDeleted, interval time.Duration) jobs.Job {
	return jobs.Job{
		Worker: jobs.Register(&purgeWorker{uc: uc}),
		Periodic: &jobs.PeriodicSpec{
			Args: purgeArgs{}, ID: "cleanup.purge_deleted", Interval: interval, RunOnStart: true, MaxAttempts: 5,
		},
	}
}
