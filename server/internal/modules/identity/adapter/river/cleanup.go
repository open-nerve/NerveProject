// Package riveradapter works the identity module's background jobs on River
// (M2 design 3.15): each worker only runs a use case.
package riveradapter

import (
	"context"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// CleanupKind is the kind of the job that deletes the expired sessions, and
// the id of its schedule.
const CleanupKind = "identity.cleanup_expired_sessions"

// cleanupTimeout bounds a run: one short statement for each thousand expired
// sessions. What a run leaves, the next one deletes.
const cleanupTimeout = time.Minute

// CleanupUseCase is the use case the job runs: app.CleanupSessions.
type CleanupUseCase interface {
	Execute(ctx context.Context) (int, error)
}

// CleanupArgs are the job's arguments: none.
type CleanupArgs struct{}

// Kind is CleanupKind.
func (CleanupArgs) Kind() string { return CleanupKind }

// CleanupWorker runs the cleanup.
type CleanupWorker struct {
	river.WorkerDefaults[CleanupArgs]
	uc CleanupUseCase
}

// NewCleanupWorker returns the worker of uc.
func NewCleanupWorker(uc CleanupUseCase) *CleanupWorker {
	return &CleanupWorker{uc: uc}
}

// Work deletes the expired sessions. A failure fails the job.
func (w *CleanupWorker) Work(ctx context.Context, _ *river.Job[CleanupArgs]) error {
	_, err := w.uc.Execute(ctx)
	return err
}

// Timeout is cleanupTimeout.
func (w *CleanupWorker) Timeout(*river.Job[CleanupArgs]) time.Duration {
	return cleanupTimeout
}

// CleanupJob is the periodic cleanup: when the server starts, then every
// interval (auth.session_cleanup_interval), each run tried once: the next one
// deletes what a failed one left.
func CleanupJob(uc CleanupUseCase, interval time.Duration) jobs.Job {
	return jobs.Job{
		Worker:   jobs.Register(NewCleanupWorker(uc)),
		Periodic: &jobs.PeriodicSpec{Args: CleanupArgs{}, Interval: interval, ID: CleanupKind, RunOnStart: true, MaxAttempts: 1},
	}
}
