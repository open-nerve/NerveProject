package rowdeletion

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"maps"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
)

// probeArgs are a module's own.
type probeArgs struct {
	Of Deletion `json:"of"`
}

func (probeArgs) Kind() string         { return "probe.delete_rows" }
func (a probeArgs) Deletion() Deletion { return a.Of }

// What a run of the job answers River: nothing when it is done, a snooze
// that goes on at once at the budget, one of half a second while the module
// holds the deletion, which then runs no step, and each failure as it is,
// River's to retry. The steps are those of the job's scope.
func TestWorkAnswersRiver(t *testing.T) {
	t.Parallel()
	enqueued, failed := time.Date(2026, 11, 17, 9, 0, 0, 0, time.UTC), errors.New("database unavailable")
	for name, tt := range map[string]struct {
		scope   string
		batches int
		hold    func() (bool, error)
		fail    string
		snooze  time.Duration // -1: none
		err     error
		ran     int
	}{
		"complete":       {ProjectScope, 100, nil, "", -1, nil, 3},
		"not held":       {ProjectScope, 100, func() (bool, error) { return false, nil }, "", -1, nil, 3},
		"the budget":     {ProjectScope, 1, nil, "", 0, nil, 1},
		"held":           {ProjectScope, 100, func() (bool, error) { return true, nil }, "", 500 * time.Millisecond, nil, 0},
		"the hold fails": {ProjectScope, 100, func() (bool, error) { return false, failed }, "", -1, failed, 0},
		"a batch fails":  {ProjectScope, 100, nil, "views", -1, errTable, 1},
		"another scope":  {"workspace", 100, nil, "", -1, nil, 2},
	} {
		t.Run(name, func(t *testing.T) {
			f, d := newTables(3), deletion()
			d.Scope, f.fail = tt.scope, tt.fail
			f.live["visits"] = f.live["visits"][:1]
			w := &Worker[probeArgs]{Runner: f.runner(tt.batches), Steps: Steps{ProjectScope: {f.step("views")}, "workspace": {f.step("visits")}}}
			if tt.hold != nil {
				w.Hold = func(_ context.Context, parent uuid.UUID, at time.Time) (bool, error) {
					if parent != d.Parent || !at.Equal(enqueued) {
						t.Errorf("asked about %s, enqueued at %s, want %s at %s", parent, at, d.Parent, enqueued)
					}
					return tt.hold()
				}
			}
			err := w.Work(t.Context(), &river.Job[probeArgs]{JobRow: &rivertype.JobRow{CreatedAt: enqueued}, Args: probeArgs{d}})
			var snooze *river.JobSnoozeError
			switch snoozed := errors.As(err, &snooze); {
			case snoozed && (tt.snooze < 0 || snooze.Duration != tt.snooze), !snoozed && tt.snooze >= 0:
				t.Errorf("Work() = %v, want a snooze of %s", err, tt.snooze)
			case !snoozed && !errors.Is(err, tt.err):
				t.Errorf("Work() = %v, want %v", err, tt.err)
			}
			if len(f.ran) != tt.ran {
				t.Errorf("ran %v, want %d batches", f.ran, tt.ran)
			}
		})
	}
	unknown := &Worker[probeArgs]{Runner: newTables(1).runner(1), Steps: Steps{}}
	if err := unknown.Work(t.Context(), &river.Job[probeArgs]{JobRow: &rivertype.JobRow{}, Args: probeArgs{deletion()}}); err == nil {
		t.Error("a scope without steps is done, want a failure")
	}
}

// Each run says how many rows it deleted, one that its budget or a failure
// ended too; a held deletion, which runs nothing, says nothing.
func TestWorkLogsWhatItDeleted(t *testing.T) {
	t.Parallel()
	for name, tt := range map[string]struct {
		batches  int
		fail     string
		held     bool
		rows     int
		complete bool
		silent   bool
	}{
		"complete":      {batches: 100, rows: 4, complete: true},
		"the budget":    {batches: 1, rows: 2},
		"a batch fails": {batches: 100, fail: "visits", rows: 3},
		"held":          {batches: 100, held: true, silent: true},
	} {
		t.Run(name, func(t *testing.T) {
			f, d := newTables(3), deletion()
			f.fail, f.live["visits"] = tt.fail, f.live["visits"][:1]
			var log bytes.Buffer
			runner := f.runner(tt.batches)
			runner.logger = slog.New(slog.NewJSONHandler(&log, nil))
			w := &Worker[probeArgs]{Runner: runner, Steps: Steps{ProjectScope: {f.step("views"), f.step("visits")}},
				Hold: func(context.Context, uuid.UUID, time.Time) (bool, error) { return tt.held, nil }}
			_ = w.Work(t.Context(), &river.Job[probeArgs]{JobRow: &rivertype.JobRow{ID: 7}, Args: probeArgs{d}})
			if tt.silent {
				if log.Len() != 0 {
					t.Errorf("logged %s, want nothing", &log)
				}
				return
			}
			var got map[string]any
			if err := json.Unmarshal(log.Bytes(), &got); err != nil {
				t.Fatalf("logged %q, want one line: %v", &log, err)
			}
			delete(got, "time")
			want := map[string]any{"level": "INFO", "msg": "rows deleted", "kind": "probe.delete_rows", "job_id": 7.0, "scope": "project",
				"parent_id": d.Parent.String(), "rows": float64(tt.rows), "complete": tt.complete}
			if !maps.Equal(got, want) {
				t.Errorf("logged %v\nwant   %v", got, want)
			}
		})
	}
}

// A run may take its budget and the batch it is in, five seconds.
func TestTimeoutIsTheBudgetAndABatch(t *testing.T) {
	t.Parallel()
	w := &Worker[probeArgs]{Runner: NewRunner(nil, nil, time.Now, 1, 45*time.Second)}
	if got := w.Timeout(nil); got != 50*time.Second {
		t.Errorf("Timeout() = %s, want 50s", got)
	}
}

// inserts is an Inserter that keeps the kinds it is told of and answers
// InsertManyTx with insert.
type inserts struct {
	kinds  []string
	insert func(context.Context, []river.InsertManyParams) error
}

func (i *inserts) Enqueues(args river.JobArgs) { i.kinds = append(i.kinds, args.Kind()) }

func (i *inserts) InsertManyTx(ctx context.Context, params []river.InsertManyParams) error {
	return i.insert(ctx, params)
}

// The jobs' kind is said once, before any is inserted. They go in at once, in
// the caller's context, its transaction, on the default queue with River's own
// attempts, and a failure is the caller's; without a job nothing is inserted,
// which River would refuse.
func TestEnqueueInsertsAllAtOnce(t *testing.T) {
	t.Parallel()
	failed, calls := errors.New("insert failed"), 0
	args := []probeArgs{{deletion()}, {deletion()}}
	inserter := &inserts{insert: func(ctx context.Context, params []river.InsertManyParams) error {
		calls++
		want := []river.InsertManyParams{{Args: args[0], InsertOpts: &river.InsertOpts{Queue: "default"}}, {Args: args[1], InsertOpts: &river.InsertOpts{Queue: "default"}}}
		if ctx != t.Context() || !reflect.DeepEqual(params, want) {
			t.Errorf("inserted %+v, want %+v in the caller's context", params, want)
		}
		return failed
	}}
	enqueue := Enqueue[probeArgs](inserter)
	if want := []string{probeArgs{}.Kind()}; !slices.Equal(inserter.kinds, want) {
		t.Errorf("said %q, want %q", inserter.kinds, want)
	}
	if err := enqueue(t.Context(), args); !errors.Is(err, failed) || calls != 1 {
		t.Errorf("enqueue() = %v after %d inserts, want the one insert's failure", err, calls)
	}
	if err := enqueue(t.Context(), nil); err != nil || calls != 1 {
		t.Errorf("enqueue() of none = %v after %d inserts, want none more", err, calls)
	}
}
