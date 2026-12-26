package bootstrap

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

func TestPurgeCursorRecordOutputFailureIsNotCompletion(t *testing.T) {
	t.Parallel()
	lost := errors.New("database fault")
	for _, fail := range []bool{false, true} {
		calls := 0
		rows := purgeFunc(func(context.Context, time.Time, int, purge.Cursor) (purge.Progress, error) {
			calls++
			r := purge.Progress{Cursor: purge.Cursor{Table: "issues", After: uuid.New()}, Scanned: 1, Deleted: 1, Done: true}
			if fail {
				return r, lost
			}
			return r, nil
		})
		uc := newPurgeDeleted([]purgeModule{{"issue", rows}}, clockAt(time.Now()), time.Now, 60*24*time.Hour, 1, time.Second)
		err := (&purgeWorker{uc: uc}).Work(t.Context(), &river.Job[purgeArgs]{JobRow: &rivertype.JobRow{Metadata: []byte(`{}`)}})
		if err == nil || !strings.Contains(err.Error(), "RecordOutput") || errors.Is(err, lost) != fail || calls != 1 {
			t.Fatalf("recording failure=%v calls=%d", err, calls)
		}
	}
}

// A run stops by itself at its budget: the worker's timeout leaves it five
// seconds more to give its progress back. The purge runs at start and every
// interval, a day in production, so a run that fails is tried again, five
// times in all.
func TestThePurgesTimeoutAndSchedule(t *testing.T) {
	t.Parallel()
	uc := newPurgeDeleted(nil, clockAt(time.Now()), time.Now, 60*24*time.Hour, 1, 2*time.Minute)
	if got := (&purgeWorker{uc: uc}).Timeout(&river.Job[purgeArgs]{}); got != 2*time.Minute+5*time.Second {
		t.Fatalf("timeout %s; want the budget and 5s", got)
	}
	spec := purgeJob(uc, 7*time.Hour).Periodic
	if spec == nil || spec.Args.Kind() != "cleanup.purge_deleted" || spec.ID != "cleanup.purge_deleted" || spec.Interval != 7*time.Hour || !spec.RunOnStart || spec.MaxAttempts != 5 {
		t.Fatalf("schedule = %+v; want cleanup.purge_deleted at start and every 7h, tried five times", spec)
	}
}

func TestPurgeCursorBadOutputDoesNotCallOwner(t *testing.T) {
	t.Parallel()
	uc := newPurgeDeleted([]purgeModule{{"issue", purgeFunc(func(context.Context, time.Time, int, purge.Cursor) (purge.Progress, error) {
		t.Fatal("owner called for bad output")
		return purge.Progress{}, nil
	})}}, clockAt(time.Now()), time.Now, 60*24*time.Hour, 1, time.Second)
	for _, raw := range []string{`{"output":null}`, `{"output":{"cursor":{"version":2}}}`, `{"output":{"cursor":{"version":1,"module":"gone","table":"issues","after":"00000000-0000-0000-0000-000000000000","cutoff":"2026-01-01T00:00:00Z"},"scanned":0,"deleted":0,"blocked":0,"complete":false}}`} {
		err := (&purgeWorker{uc: uc}).Work(t.Context(), &river.Job[purgeArgs]{JobRow: &rivertype.JobRow{Metadata: []byte(raw)}})
		if err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
}
