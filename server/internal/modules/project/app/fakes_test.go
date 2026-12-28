package app_test

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The use cases' clock stands at clockNow, finer than a stored time: the
// fakes store a time as PostgreSQL's timestamptz does, to the microsecond,
// and answer the row as stored. A use case that answered its own instant
// instead of the row as stored would answer clockNow.
var (
	clockNow = time.Date(2026, 10, 1, 10, 0, 0, 123456789, time.UTC)
	now      = clockNow.Truncate(time.Microsecond)
)

// callLog records the calls of the fakes that share it, in order, each with
// its arguments, and " outside tx" when it ran outside a transaction.
type callLog struct{ calls []string }

func (l *callLog) add(ctx context.Context, format string, args ...any) {
	sharedtest.Note(ctx, &l.calls, format, args...)
}

// clock is the use cases' clock at clockNow, each reading noted in l.
func (l *callLog) clock() sharedtest.Clock { return sharedtest.Clock{At: clockNow, Log: &l.calls} }

// as is a context carrying the caller id.
func as(id uuid.UUID) context.Context {
	return shared.WithActor(context.Background(), shared.Actor{UserID: id})
}
