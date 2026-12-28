package riveradapter

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type cleanupCall struct {
	result app.SweepResult
	err    error
	calls  int
	cursor app.SweepCursor
}

func (f *cleanupCall) Execute(_ context.Context, c app.SweepCursor) (app.SweepResult, error) {
	f.calls++
	f.cursor = c
	return f.result, f.err
}

type scopeCall struct {
	cleanupCall
	kind  domain.ScopeKind
	id    uuid.UUID
	stamp domain.DeletionStamp
}

func (f *scopeCall) Execute(ctx context.Context, k domain.ScopeKind, id uuid.UUID, s domain.DeletionStamp, c app.SweepCursor) (app.SweepResult, error) {
	f.kind, f.id, f.stamp = k, id, s
	return f.cleanupCall.Execute(ctx, c)
}

func TestAssetWorkersRequireDurableOutput(t *testing.T) {
	for _, failed := range []bool{false, true} {
		fault := errors.New("object delete failed")
		c := app.SweepCursor{Version: 1, Stage: app.StageRows, After: uuid.NewV7(), Cutoff: time.Now().UTC(), RuntimeCutoff: time.Now().Add(-24 * time.Hour).UTC()}
		uc := &cleanupCall{result: app.SweepResult{Cursor: c, Scanned: 1}}
		if failed {
			uc.err = fault
		}
		err := NewCleanupWorker(uc, time.Second).Work(t.Context(), &river.Job[CleanupArgs]{JobRow: &rivertype.JobRow{}})
		if err == nil || !strings.Contains(err.Error(), "RecordOutput") || uc.calls != 1 || uc.cursor != (app.SweepCursor{}) || (failed && !errors.Is(err, fault)) {
			t.Fatalf("cleanup output failure=%v calls=%d cursor=%+v", err, uc.calls, uc.cursor)
		}
		args := DeleteScopeArgs{Scope: domain.ScopeProject, ID: uuid.NewV7(), At: c.Cutoff}
		c.Stage = app.StageScope
		c.RuntimeCutoff = time.Time{}
		scope := &scopeCall{cleanupCall: cleanupCall{result: app.SweepResult{Cursor: c, Scanned: 1}}}
		if failed {
			scope.err = fault
		}
		err = NewDeleteScopeWorker(scope, time.Second).Work(t.Context(), &river.Job[DeleteScopeArgs]{JobRow: &rivertype.JobRow{}, Args: args})
		if err == nil || !strings.Contains(err.Error(), "RecordOutput") || scope.calls != 1 || scope.id != args.ID || scope.kind != args.Scope || !scope.stamp.At.Equal(args.At) || (failed && !errors.Is(err, fault)) {
			t.Fatalf("scope output failure=%v calls=%d", err, scope.calls)
		}
	}
}

// A cleanup that went on past failures, in this run or in one before its
// snooze, fails at its end with their number and the first one; before its
// end it only goes on.
func TestTheCleanupFailsAtItsEndForWhatItPassedOver(t *testing.T) {
	cursor := app.SweepCursor{Version: 1, Stage: app.StageObjects, Cutoff: time.Now().UTC(), RuntimeCutoff: time.Now().Add(-24 * time.Hour).UTC()}
	done := cursor
	done.Stage = app.StageDone
	earlier := `{"output":{"cursor":{"version":1,"stage":"objects","after":"00000000-0000-0000-0000-000000000000","token":"","object_after":"","cutoff":"2026-01-01T00:00:00Z","runtime_cutoff":"2025-12-31T00:00:00Z"},"scanned":0,"removed":0,"failed":1,"failure":"the first is held","complete":false}}`
	for _, tt := range []struct {
		name, metadata string
		result         app.SweepResult
		want           string
	}{
		{"none passed over", `{}`, app.SweepResult{Cursor: done, Complete: true}, ""},
		{"one passed over", `{}`, app.SweepResult{Cursor: done, Complete: true, Failed: 1, Failure: "the disk is read-only"}, "passed over 1 failures, the first: the disk is read-only"},
		{"one more than before", earlier, app.SweepResult{Cursor: done, Complete: true, Failed: 1, Failure: "the second is held"}, "passed over 2 failures, the first: the first is held"},
		{"only before", earlier, app.SweepResult{Cursor: done, Complete: true}, "passed over 1 failures, the first: the first is held"},
		{"not at its end yet", `{}`, app.SweepResult{Cursor: cursor, Failed: 1, Failure: "the disk is read-only"}, ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			// Outside River the output cannot be recorded, which the error tells too.
			err := NewCleanupWorker(&cleanupCall{result: tt.result}, time.Second).
				Work(t.Context(), &river.Job[CleanupArgs]{JobRow: &rivertype.JobRow{Metadata: []byte(tt.metadata)}})
			if err == nil || strings.Contains(err.Error(), "passed over") != (tt.want != "") || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("Work = %v; want it to tell %q", err, tt.want)
			}
		})
	}
}

// The cleanup runs at start and every interval, each run tried once: it goes
// on past what fails, and the next interval's starts over.
func TestTheCleanupsSchedule(t *testing.T) {
	spec := CleanupJob(&cleanupCall{}, 3*time.Hour, time.Second).Periodic
	if spec == nil || spec.Args.Kind() != CleanupKind || spec.ID != CleanupKind || spec.Interval != 3*time.Hour || !spec.RunOnStart || spec.MaxAttempts != 1 {
		t.Fatalf("schedule = %+v; want %s at start and every 3h, tried once", spec, CleanupKind)
	}
}

func TestAssetWorkersRejectInvalidProgress(t *testing.T) {
	for _, raw := range []string{`null`, `{"output":null}`, `{"output":{}}`, `{"output":{"cursor":{"version":2}}}`, `{"output":{"cursor":{"version":1},"extra":true}}`} {
		uc := &cleanupCall{}
		err := NewCleanupWorker(uc, time.Second).Work(t.Context(), &river.Job[CleanupArgs]{JobRow: &rivertype.JobRow{Metadata: []byte(raw)}})
		if err == nil || uc.calls != 0 {
			t.Fatalf("accepted progress %s: %v calls=%d", raw, err, uc.calls)
		}
	}
}
