package riveradapter

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// CleanupJob is the periodic cleanup: when the server starts, then every
// interval (files.cleanup_interval), each run tried once: it goes on past what
// the storage fails at, and the next one starts over.
func CleanupJob(uc CleanupUseCase, interval, budget time.Duration) jobs.Job {
	return jobs.Job{
		Worker:   jobs.Register(NewCleanupWorker(uc, budget)),
		Periodic: &jobs.PeriodicSpec{Args: CleanupArgs{}, ID: CleanupKind, Interval: interval, RunOnStart: true, MaxAttempts: 1},
	}
}
func DeleteScopeJob(uc DeleteScopeUseCase, budget time.Duration) jobs.Job {
	return jobs.Job{Worker: jobs.Register(NewDeleteScopeWorker(uc, budget))}
}
