package purge

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
)

type protectedProbe struct {
	candidates []uuid.UUID
	remove     func(context.Context, []uuid.UUID) ([]uuid.UUID, error)
	calls      int
}

func (q *protectedProbe) Candidates(context.Context, candidateParams) ([]uuid.UUID, error) {
	return q.candidates, nil
}
func (q *protectedProbe) Delete(ctx context.Context, p deleteParams) ([]uuid.UUID, error) {
	q.calls++
	return q.remove(ctx, p.Ids)
}

// page is one page of the probe's step after after.
func (q *protectedProbe) page(ctx context.Context, after uuid.UUID, limit int) (Page, error) {
	return Protected("probe", q.Candidates, q.Delete).Delete(ctx, Batch{Cutoff: time.Now(), After: after, Limit: limit, References: protectedRefs()})
}

func TestProtectedPurgeKeepsCommittedProgressOnError(t *testing.T) {
	for _, failure := range []error{&pgconn.PgError{Code: "23503", SchemaName: "public", TableName: "unrelated", ConstraintName: "unknown"}, &pgconn.PgError{Code: "23001"}, &pgconn.PgError{Code: "40P01"}, context.Canceled} {
		q := &protectedProbe{candidates: []uuid.UUID{protectedID(1), protectedID(2), protectedID(3)}}
		q.remove = func(_ context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
			if len(ids) > 1 {
				return nil, protectedError()
			}
			if ids[0] == protectedID(1) {
				return ids, nil
			}
			if ids[0] != protectedID(2) {
				t.Fatalf("continued after unknown error: ids = %+v", ids)
			}
			return nil, failure
		}
		got, err := q.page(t.Context(), uuid.Nil(), 3)
		want := Page{Scanned: 1, Deleted: 1, After: protectedID(1)}
		if got != want || !errors.Is(err, failure) || q.calls != 3 {
			t.Fatalf("partial=%+v %v calls=%d", got, err, q.calls)
		}
	}
}

func TestProtectedPurgeDoesNotFallbackForUnknownFailure(t *testing.T) {
	lost := &pgconn.PgError{Code: "23503", SchemaName: "public", TableName: "probe_asset", ConstraintName: "unknown"}
	q := &protectedProbe{candidates: []uuid.UUID{protectedID(3)}, remove: func(context.Context, []uuid.UUID) ([]uuid.UUID, error) { return nil, lost }}
	got, err := q.page(t.Context(), protectedID(2), 3)
	if got != (Page{After: protectedID(2)}) || err != lost || q.calls != 1 {
		t.Fatalf("unknown=%+v %v calls=%d", got, err, q.calls)
	}
}

func TestProtectedPurgeCountsMissingCandidateAsScanned(t *testing.T) {
	q := &protectedProbe{candidates: []uuid.UUID{protectedID(1), protectedID(2)}, remove: func(context.Context, []uuid.UUID) ([]uuid.UUID, error) { return nil, nil }}
	got, err := q.page(t.Context(), uuid.Nil(), 2)
	if err != nil || got != (Page{Scanned: 2, After: protectedID(2)}) || q.calls != 1 {
		t.Fatalf("concurrent absence=%+v %v calls=%d", got, err, q.calls)
	}
}

// Candidates that are more than asked for, or that do not go forward from the
// cursor, are refused before anything is deleted.
func TestProtectedPurgeRefusesImpossibleCandidates(t *testing.T) {
	for _, tt := range []struct {
		name       string
		candidates []uuid.UUID
	}{
		{"more than asked for", []uuid.UUID{protectedID(2), protectedID(3), protectedID(4)}},
		{"the cursor's own", []uuid.UUID{protectedID(1), protectedID(2)}},
		{"twice the same", []uuid.UUID{protectedID(2), protectedID(2)}},
		{"backwards", []uuid.UUID{protectedID(3), protectedID(2)}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			q := &protectedProbe{candidates: tt.candidates, remove: func(_ context.Context, ids []uuid.UUID) ([]uuid.UUID, error) { return ids, nil }}
			if got, err := q.page(t.Context(), protectedID(1), 2); err == nil || got != (Page{After: protectedID(1)}) || q.calls != 0 {
				t.Errorf("a page of %v = %+v, %v after %d deletions; want it refused before any", tt.candidates, got, err, q.calls)
			}
		})
	}
}

// Trying the rows one by one, the step stops between two of them once its
// context has ended, and answers what it committed.
func TestProtectedPurgeStopsBetweenRows(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	q := &protectedProbe{candidates: []uuid.UUID{protectedID(1), protectedID(2)}}
	q.remove = func(_ context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
		if len(ids) > 1 {
			return nil, protectedError()
		}
		cancel()
		return ids, nil
	}
	if got, err := q.page(ctx, uuid.Nil(), 2); !errors.Is(err, context.Canceled) || got != (Page{Scanned: 1, Deleted: 1, After: protectedID(1)}) || q.calls != 2 {
		t.Errorf("a page = %+v, %v after %d deletions; want the first row's progress and %v", got, err, q.calls, context.Canceled)
	}
}

// A table's one statement gets the page's bounds, and its answer is the page;
// when it fails nothing was committed, and the cursor stays.
func TestRowsIsOneStatementAPage(t *testing.T) {
	t.Parallel()
	type params struct {
		AfterID    uuid.UUID
		Cutoff     *time.Time
		BatchLimit int32
	}
	type answer struct {
		Scanned int32
		Deleted int32
		AfterID uuid.UUID
	}
	lost, cutoff := errors.New("connection lost"), time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	step := Rows("probe", func(_ context.Context, p params) (answer, error) {
		if !p.Cutoff.Equal(cutoff) || p.BatchLimit != 5 {
			t.Errorf("a page of %+v", p)
		}
		if p.AfterID == protectedID(9) {
			return answer{}, lost
		}
		return answer{4, 3, protectedID(8)}, nil
	})
	if got, err := step.Delete(t.Context(), Batch{Cutoff: cutoff, After: protectedID(1), Limit: 5}); err != nil || got != (Page{Scanned: 4, Deleted: 3, After: protectedID(8)}) {
		t.Errorf("a page = %+v, %v", got, err)
	}
	if got, err := step.Delete(t.Context(), Batch{Cutoff: cutoff, After: protectedID(9), Limit: 5}); err != lost || got != (Page{After: protectedID(9)}) {
		t.Errorf("a failed page = %+v, %v", got, err)
	}
	if p := New([]Step{step, Protected("other", (&protectedProbe{}).Candidates, (&protectedProbe{}).Delete)}); !slices.Equal(p.ProtectedTables(), []string{"other"}) {
		t.Errorf("protected %v, want only the step of Protected", p.ProtectedTables())
	}
}

// The references a row may be kept by are the Purger's (Keeping), not the
// step's: the row one of them refers to is passed over, blocked, and the page
// is good; the same Purger without them fails on it, saying which table.
func TestKeepingPassesOverTheRowsItsReferencesReferTo(t *testing.T) {
	q := &protectedProbe{candidates: []uuid.UUID{protectedID(1)}, remove: func(context.Context, []uuid.UUID) ([]uuid.UUID, error) { return nil, protectedError() }}
	p := New([]Step{Protected("probe", q.Candidates, q.Delete)})
	got, err := p.Keeping(protectedRefs()).Page(t.Context(), time.Now(), 5, Cursor{})
	if want := (Progress{Cursor: Cursor{Table: "probe", After: protectedID(1)}, Scanned: 1, Blocked: 1}); err != nil || got != want {
		t.Errorf("keeping: %+v, %v; want %+v", got, err, want)
	}
	if got, err := p.Page(t.Context(), time.Now(), 5, Cursor{}); err == nil || !strings.Contains(err.Error(), "purge probe") || got.Scanned != 0 {
		t.Errorf("without its references: %+v, %v; want the refusal", got, err)
	}
}
