package purge

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"
)

func TestPurgeCursorResume(t *testing.T) {
	cutoff := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	low, high := uuid.NewV7(), uuid.NewV7()
	if low.Compare(high) > 0 {
		low, high = high, low
	}
	lost := errors.New("later page failed")
	calls := 0
	from := func(b Batch, want uuid.UUID) {
		t.Helper()
		if b.After != want {
			t.Fatalf("call %d is after %s, want %s", calls, b.After, want)
		}
	}
	steps := []Step{
		{Table: "first", protected: true, Delete: func(_ context.Context, b Batch) (Page, error) {
			calls++
			if b.Cutoff != cutoff || b.Limit != 2 {
				t.Fatalf("batch=%+v", b)
			}
			switch calls {
			case 1:
				from(b, uuid.Nil())
				return Page{Scanned: 1, Blocked: 1, After: low}, nil
			case 2:
				from(b, low) // which was blocked
				return Page{Scanned: 1, Deleted: 1, After: high}, lost
			case 3:
				from(b, high) // which was committed before the failure
				return Page{After: b.After}, nil
			default:
				t.Fatalf("call %d of an exhausted table", calls)
				return Page{}, nil
			}
		}},
		{Table: "last", Delete: func(_ context.Context, b Batch) (Page, error) {
			calls++
			from(b, uuid.Nil())
			return Page{}, nil
		}},
	}
	p := New(steps)
	steps[0].Table = "changed"
	tables := p.Tables()
	tables[0] = "changed again"
	protected := p.ProtectedTables()
	protected[0] = "also changed"
	if !slices.Equal(p.Tables(), []string{"first", "last"}) || !slices.Equal(p.ProtectedTables(), []string{"first"}) {
		t.Fatalf("purges %q, %q of them protected; want first and last, the first protected, whatever its caller changes", p.Tables(), p.ProtectedTables())
	}
	first, err := p.Page(t.Context(), cutoff, 2, Cursor{})
	if err != nil || first.Done || first.Scanned != 1 || first.Deleted != 0 || first.Blocked != 1 || first.Cursor != (Cursor{"first", low}) || calls != 1 {
		t.Fatalf("first=%+v %v calls=%d", first, err, calls)
	}
	second, err := p.Page(t.Context(), cutoff, 2, first.Cursor)
	if !errors.Is(err, lost) || second.Done || second.Deleted != 1 || second.Scanned != 1 || second.Cursor != (Cursor{"first", high}) || calls != 2 {
		t.Fatalf("error progress=%+v %v calls=%d", second, err, calls)
	}
	third, err := p.Page(t.Context(), cutoff, 2, second.Cursor)
	if err != nil || third.Done || third.Cursor != (Cursor{Table: "last"}) || calls != 3 {
		t.Fatalf("table advance=%+v %v", third, err)
	}
	last, err := p.Page(t.Context(), cutoff, 2, third.Cursor)
	if err != nil || !last.Done || calls != 4 {
		t.Fatalf("end=%+v %v calls=%d", last, err, calls)
	}
}

func TestPurgeCursorRejectsInvalidInput(t *testing.T) {
	p := New([]Step{{Table: "one", Delete: func(context.Context, Batch) (Page, error) { t.Fatal("store called"); return Page{}, nil }}})
	for _, cursor := range []Cursor{{Table: "unknown"}, {After: uuid.New()}} {
		if _, err := p.Page(t.Context(), time.Now(), 1, cursor); err == nil {
			t.Fatalf("accepted %+v", cursor)
		}
	}
	for _, limit := range []int{-1, 0, 2147483648} {
		if _, err := p.Page(t.Context(), time.Now(), limit, Cursor{}); err == nil {
			t.Fatalf("accepted limit %d", limit)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := p.Page(ctx, time.Now(), 1, Cursor{}); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel=%v", err)
	}
}

// A step that answers what no page can come to is an error, told with the
// step's own if it failed too, and the cursor stays.
func TestPurgeRefusesAnImpossiblePage(t *testing.T) {
	lost, before, after, next := errors.New("connection lost"), protectedID(1), protectedID(2), protectedID(3)
	for _, tt := range []struct {
		name string
		page Page
		err  error
	}{
		{"more rows than asked for", Page{Scanned: 6, After: next}, nil},
		{"fewer than none", Page{Scanned: -1, After: after}, nil},
		{"fewer than none deleted", Page{Scanned: 1, Deleted: -1, After: next}, nil},
		{"fewer than none blocked", Page{Scanned: 1, Blocked: -1, After: next}, nil},
		{"more deleted than seen", Page{Scanned: 1, Deleted: 2, After: next}, nil},
		{"more deleted and blocked than seen", Page{Scanned: 3, Deleted: 2, Blocked: 2, After: next}, nil},
		{"moved on without a row", Page{After: next}, nil},
		{"rows without moving on", Page{Scanned: 1, After: after}, nil},
		{"rows from before", Page{Scanned: 1, After: before}, nil},
		{"failed without a cursor", Page{}, lost},
	} {
		t.Run(tt.name, func(t *testing.T) {
			p := New([]Step{{Table: "one", Delete: func(context.Context, Batch) (Page, error) { return tt.page, tt.err }}})
			got, err := p.Page(t.Context(), time.Now(), 5, Cursor{"one", after})
			if err == nil || !strings.Contains(err.Error(), "invalid purge progress from one") || tt.err != nil && !errors.Is(err, tt.err) || got != (Progress{Cursor: Cursor{"one", after}}) {
				t.Errorf("%+v, %v gives %+v, %v; want it refused, with the step's error, and the cursor where it was", tt.page, tt.err, got, err)
			}
		})
	}
}
