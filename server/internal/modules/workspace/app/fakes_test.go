package app_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The write use cases' clock stands at clockNow, finer than a stored time:
// the fakes store a time as PostgreSQL's timestamptz does, to the
// microsecond, and answer the row as stored, at now. A use case that
// answered its own instant instead of the row as stored would answer
// clockNow.
var (
	clockNow = time.Date(2026, 9, 29, 10, 0, 0, 123456789, time.UTC)
	now      = stored(clockNow)
)

// stored is t as the database keeps it.
func stored(t time.Time) time.Time {
	return t.Truncate(time.Microsecond)
}

// callLog records the calls of the fakes that share it, in order, each with
// its arguments, and " outside tx" when it ran outside a transaction.
type callLog struct{ calls []string }

func (l *callLog) add(ctx context.Context, format string, args ...any) {
	sharedtest.Note(ctx, &l.calls, format, args...)
}

// clock is the use cases' clock at clockNow, each reading noted in l.
func (l *callLog) clock() sharedtest.Clock { return sharedtest.Clock{At: clockNow, Log: &l.calls} }

// answeredAs fails the test unless the problem the API answers for err,
// the first *shared.Error in its chain, is want, a refusal of the contract;
// or, when want is a failure, no *shared.Error, there is none: a 500. name
// names the case.
func answeredAs(t *testing.T, name string, err, want error) {
	t.Helper()
	var se, refusal *shared.Error
	switch {
	case !errors.As(want, &refusal) && errors.As(err, &se):
		t.Errorf("%s: Execute() = %v, which is also %s", name, err, se.Code)
	case refusal != nil && (!errors.As(err, &se) || !se.Is(want)):
		t.Errorf("%s: Execute() = %v, answered as another problem; want %v", name, err, want)
	}
}

// show is *s quoted, or <nil>.
func show(s *string) string {
	if s == nil {
		return "<nil>"
	}
	return fmt.Sprintf("%q", *s)
}
