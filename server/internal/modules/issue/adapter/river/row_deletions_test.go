package riveradapter

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// insertManyCall is an Inserter that answers InsertManyTx with itself.
type insertManyCall func(context.Context, []river.InsertManyParams) error

func (f insertManyCall) InsertTx(context.Context, river.JobArgs, *river.InsertOpts) error {
	return errors.New("a deletion inserted a job alone")
}

func (f insertManyCall) InsertManyTx(ctx context.Context, params []river.InsertManyParams) error {
	return f(ctx, params)
}

// The jobs carry each its scope and its parent and the deletion's moment and
// actor, on the default queue with River's default attempts, inserted at once
// in the caller's context (its transaction).
func TestRowDeletionsEnqueue(t *testing.T) {
	ctx := t.Context()
	at := time.Date(2026, 10, 28, 1, 2, 3, 123456000, time.UTC)
	parents, by := []app.DeletedParent{{Scope: "project", ID: uuid.NewV7()}, {Scope: "workspace_drafts", ID: uuid.NewV7()}}, uuid.NewV7()
	failure := errors.New("insert failed")
	calls := 0
	q := NewRowDeletions(insertManyCall(func(got context.Context, params []river.InsertManyParams) error {
		calls++
		if got != ctx || len(params) != 2 {
			t.Fatalf("context replaced or %d jobs for two parents", len(params))
		}
		for n, p := range params {
			raw, err := json.Marshal(p.Args)
			if err != nil {
				t.Fatal(err)
			}
			var payload map[string]any
			if err := json.Unmarshal(raw, &payload); err != nil {
				t.Fatal(err)
			}
			if want := map[string]any{"scope": parents[n].Scope, "id": parents[n].ID.String(), "at": at.Format(time.RFC3339Nano), "by": by.String()}; p.Args.Kind() != "issue.delete_rows" || !reflect.DeepEqual(payload, want) {
				t.Fatalf("job %d of kind %s: %v; want %v", n, p.Args.Kind(), payload, want)
			}
			if p.InsertOpts == nil || !reflect.DeepEqual(*p.InsertOpts, river.InsertOpts{Queue: "default"}) {
				t.Fatalf("job %d opts=%+v", n, p.InsertOpts)
			}
		}
		return failure
	}))
	if err := q.Enqueue(ctx, parents, at, by); !errors.Is(err, failure) || calls != 1 {
		t.Fatalf("Enqueue=%v calls=%d; want the inserter's failure once", err, calls)
	}
}
