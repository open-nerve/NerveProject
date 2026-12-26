package jobs

import (
	"context"
	"log/slog"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
)

// failureLog logs each failed attempt of every job, so no worker logs its
// own. River's line on one is its routine, which only the debug level shows
// (riverLog). It warns while the job has attempts left; the last one is an
// error, for the job is then given up.
//
// River asks it only about the attempts it counts as failed. A snooze is
// none, nor is a job that the shutdown cut short: River puts that one back
// with its attempt, to run at the next start.
type failureLog struct{ logger *slog.Logger }

var _ river.ErrorHandler = failureLog{}

func (l failureLog) HandleError(ctx context.Context, job *rivertype.JobRow, err error) *river.ErrorHandlerResult {
	l.log(ctx, job, "job failed", slog.Any("error", err))
	return nil
}

// HandlePanic logs what River's own ERROR line about a panic, which has the
// job and the value, leaves out: which attempt it was, whether the job is
// given up, and the stack.
func (l failureLog) HandlePanic(ctx context.Context, job *rivertype.JobRow, _ any, trace string) *river.ErrorHandlerResult {
	l.log(ctx, job, "job panicked", slog.String("stack", trace))
	return nil
}

func (l failureLog) log(ctx context.Context, job *rivertype.JobRow, what string, detail slog.Attr) {
	level, next := slog.LevelWarn, "; trying again"
	if job.Attempt >= job.MaxAttempts {
		level, next = slog.LevelError, "; given up"
	}
	l.logger.LogAttrs(ctx, level, what+next, slog.String("kind", job.Kind), slog.Int64("job_id", job.ID),
		slog.Int("attempt", job.Attempt), slog.Int("max_attempts", job.MaxAttempts), detail)
}
