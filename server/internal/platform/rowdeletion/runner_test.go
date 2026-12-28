package rowdeletion

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"testing"
	"time"
	"uuid"
)

// tables is a deleted parent's undeleted rows in three tables, and the
// transactions and the clock of the runs over them. Each committed
// transaction moves the clock on a minute.
type tables struct {
	live    map[string][]uuid.UUID
	ran     []string // table after cursor, of each batch
	batches []Batch
	commits int
	inTx    bool
	start   time.Time
	// fail is the table whose batch fails, failCommit the transaction whose
	// commit does.
	fail       string
	failCommit int
}

var (
	order    = []string{"views", "favorites", "visits"}
	errTable = errors.New("lock timeout")
)

// newTables has n rows in each table, a later table's ids below an earlier
// one's: a cursor carried from one step into the next would pass over them.
func newTables(n int) *tables {
	f := &tables{live: map[string][]uuid.UUID{}, start: time.Now()}
	for _, table := range slices.Backward(order) {
		for range n {
			f.live[table] = append(f.live[table], uuid.NewV7())
		}
	}
	return f
}

func (f *tables) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	before := map[string][]uuid.UUID{}
	for table, ids := range f.live {
		before[table] = slices.Clone(ids)
	}
	f.inTx = true
	defer func() { f.inTx = false }()
	err := fn(ctx)
	if err == nil && f.commits+1 == f.failCommit {
		err = errTable
	}
	if err != nil {
		f.live = before
		return err
	}
	f.commits++
	return nil
}

func (f *tables) now() time.Time { return f.start.Add(time.Duration(f.commits) * time.Minute) }

// params are the parameters sqlc generates of a batch statement.
type params struct {
	At        time.Time
	DeletedBy uuid.UUID
	ParentID  uuid.UUID
	After     uuid.UUID
	Batch     int32
}

// step deletes the first Limit of the table's rows after the cursor, in a
// transaction only, and answers their ids greatest first, as a statement may.
func (f *tables) step(table string) Step {
	return Rows(table, func(context.Context) *tables { return f }, func(q *tables, _ context.Context, p params) ([]uuid.UUID, error) {
		if !q.inTx {
			return nil, errors.New("a batch outside a transaction")
		}
		q.ran = append(q.ran, fmt.Sprintf("%s after %s", table, p.After))
		q.batches = append(q.batches, Batch{Parent: p.ParentID, After: p.After, Limit: int(p.Batch), At: p.At, By: p.DeletedBy})
		if table == q.fail {
			return nil, errTable
		}
		var out []uuid.UUID
		for _, id := range q.live[table] {
			if id.Compare(p.After) > 0 && len(out) < int(p.Batch) {
				out = append(out, id)
			}
		}
		q.live[table] = slices.DeleteFunc(q.live[table], func(id uuid.UUID) bool { return slices.Contains(out, id) })
		slices.Reverse(out)
		return out, nil
	})
}

func (f *tables) steps() []Step {
	var steps []Step
	for _, table := range order {
		steps = append(steps, f.step(table))
	}
	return steps
}

// runner deletes two rows a batch; its budget is up after the given number of
// committed batches.
func (f *tables) runner(batches int) *Runner {
	return NewRunner(f, slog.New(slog.DiscardHandler), f.now, 2, time.Duration(batches)*time.Minute)
}

// deletion is long past by the business clock, whose moments a run only
// stamps.
func deletion() Deletion {
	return Deletion{Scope: ProjectScope, Parent: uuid.NewV7(), At: time.Date(2026, 9, 1, 8, 0, 0, 0, time.UTC), By: uuid.NewV7()}
}

// The steps run in their order, each from its table's start and until a batch
// finds nothing, each batch in a transaction of its own, after the greatest
// id of the one before and with the deletion's moment and account.
func TestRunDrainsEachTableInItsTurn(t *testing.T) {
	t.Parallel()
	f, d := newTables(3), deletion()
	var want []string
	for _, table := range order {
		ids := f.live[table]
		for _, after := range []uuid.UUID{{}, ids[1], ids[2]} {
			want = append(want, fmt.Sprintf("%s after %s", table, after))
		}
	}
	got, err := f.runner(100).Run(t.Context(), f.steps(), d)
	if err != nil || got != (Result{Deleted: 9, Complete: true}) {
		t.Fatalf("Run() = %+v, %v", got, err)
	}
	if !slices.Equal(f.ran, want) || f.commits != len(want) {
		t.Errorf("batches %v\nwant    %v, each committed, not %d", f.ran, want, f.commits)
	}
	for i, b := range f.batches {
		if b.Parent != d.Parent || b.Limit != 2 || !b.At.Equal(d.At) || b.By != d.By {
			t.Errorf("batch %d = %+v, want two rows of %+v", i, b, d)
		}
	}
	if again, err := f.runner(100).Run(t.Context(), f.steps(), d); err != nil || again != (Result{Complete: true}) {
		t.Errorf("another run = %+v, %v, want nothing left", again, err)
	}
}

// A batch whose rows are all another deletion's moves the cursor on: the rows
// after them are still reached, and only a batch without a candidate is the
// last.
func TestRunPassesOverRowsThatAreNotItsOwn(t *testing.T) {
	t.Parallel()
	f := newTables(3)
	ids := f.live["views"]
	var afters []uuid.UUID
	steps := []Step{{Table: "relations", Delete: func(_ context.Context, b Batch) (Progress, error) {
		afters = append(afters, b.After)
		switch b.After {
		case uuid.Nil():
			return Progress{After: ids[1], Candidates: 2}, nil
		case ids[1]:
			return Progress{After: ids[2], Candidates: 1, Written: 1}, nil
		}
		return Progress{}, nil
	}}}
	got, err := f.runner(100).Run(t.Context(), steps, deletion())
	if want := []uuid.UUID{{}, ids[1], ids[2]}; err != nil || got != (Result{Deleted: 1, Complete: true}) || !slices.Equal(afters, want) {
		t.Errorf("Run() = %+v, %v after %v, want one row, after %v", got, err, afters, want)
	}
}

// At its budget, which all steps share, a run stops before the next batch,
// incomplete whether anything is left or not; the next one goes on with what
// is left, from each table's start.
func TestRunStopsAtItsBudget(t *testing.T) {
	t.Parallel()
	for _, tt := range []struct {
		batches, deleted int
		next             string // the table the next run finds its first row in
	}{
		{1, 2, "views"},     // in the middle of a table
		{3, 3, "favorites"}, // between two
		{5, 6, "visits"},    // with a table empty, which nothing has told yet
		{8, 9, ""},          // with all of them empty
	} {
		t.Run(fmt.Sprintf("%d batches", tt.batches), func(t *testing.T) {
			f, d := newTables(3), deletion()
			got, err := f.runner(tt.batches).Run(t.Context(), f.steps(), d)
			if err != nil || got != (Result{Deleted: tt.deleted}) || f.commits != tt.batches {
				t.Fatalf("Run() = %+v, %v after %d batches, want %d rows after %d", got, err, f.commits, tt.deleted, tt.batches)
			}
			next := ""
			for _, table := range order {
				if next == "" && len(f.live[table]) > 0 {
					next = table
				}
			}
			if next != tt.next {
				t.Errorf("rows are left from %q on, want %q", next, tt.next)
			}
			rest, err := f.runner(tt.batches+100).Run(t.Context(), f.steps(), d)
			if err != nil || rest != (Result{Deleted: 9 - tt.deleted, Complete: true}) {
				t.Errorf("the next run = %+v, %v, want the other %d rows", rest, err, 9-tt.deleted)
			}
		})
	}
}

// A batch that fails, or whose commit does, ends the run with its error,
// whole; what was committed before stays, and is all that counts.
func TestRunStopsAtAFailure(t *testing.T) {
	t.Parallel()
	for name, f := range map[string]*tables{"statement": newTables(3), "commit": newTables(3)} {
		if name == "statement" {
			f.fail = "favorites"
		} else {
			f.failCommit = 4
		}
		got, err := f.runner(100).Run(t.Context(), f.steps(), deletion())
		if !errors.Is(err, errTable) || got != (Result{Deleted: 3}) || f.commits != 3 {
			t.Errorf("%s: Run() = %+v, %v after %d commits, want three rows and the failure", name, got, err, f.commits)
		}
		if len(f.live["favorites"]) != 3 || len(f.live["visits"]) != 3 {
			t.Errorf("%s: rows left %v, want the failed table's and the next one's", name, f.live)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	f := newTables(3)
	if _, err := f.runner(100).Run(ctx, f.steps(), deletion()); !errors.Is(err, context.Canceled) || len(f.ran) != 0 {
		t.Errorf("a cancelled run = %v after %v, want nothing tried", err, f.ran)
	}
}

// Without steps, which a scope the module does not know has none of, a
// parent, or the deletion's moment and account, or in batches of a size the
// statements cannot take, nothing is written.
func TestRunRefusesAnIncompleteDeletion(t *testing.T) {
	t.Parallel()
	for name, change := range map[string]func(*Deletion, *[]Step){
		"scope":   func(_ *Deletion, steps *[]Step) { *steps = nil },
		"parent":  func(d *Deletion, _ *[]Step) { d.Parent = uuid.Nil() },
		"moment":  func(d *Deletion, _ *[]Step) { d.At = time.Time{} },
		"account": func(d *Deletion, _ *[]Step) { d.By = uuid.Nil() },
	} {
		f, d := newTables(1), deletion()
		steps := f.steps()
		change(&d, &steps)
		if got, err := f.runner(100).Run(t.Context(), steps, d); err == nil || got != (Result{}) || len(f.ran) != 0 {
			t.Errorf("without its %s: Run() = %+v, %v after %v", name, got, err, f.ran)
		}
	}
	for _, batch := range []int{0, -1, math.MaxInt32 + 1} {
		f := newTables(1)
		if got, err := NewRunner(f, slog.New(slog.DiscardHandler), f.now, batch, time.Hour).Run(t.Context(), f.steps(), deletion()); err == nil || got != (Result{}) || len(f.ran) != 0 {
			t.Errorf("batches of %d: Run() = %+v, %v after %v", batch, got, err, f.ran)
		}
	}
}
