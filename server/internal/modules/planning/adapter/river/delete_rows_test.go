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

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
)

type deleteRowsCall func(context.Context, uuid.UUID, time.Time, uuid.UUID) (app.DeleteRowsResult, error)

func (f deleteRowsCall) Execute(ctx context.Context, project uuid.UUID, at time.Time, by uuid.UUID) (app.DeleteRowsResult, error) {
	return f(ctx, project, at, by)
}

// A complete run ends the job, a run stopped at its budget snoozes it, a failure is River's to retry; the job's
// timeout is its budget and five seconds.
func TestDeleteRowsWorkerMapsBudgetAndTimeout(t *testing.T) {
	args := DeleteRowsArgs{ProjectID: uuid.NewV7(), At: time.Now().Add(-61 * 24 * time.Hour), By: uuid.NewV7()}
	failure := errors.New("database unavailable")
	for _, tt := range []struct {
		name     string
		complete bool
		err      error
	}{{"complete", true, nil}, {"snooze", false, nil}, {"failed", false, failure}} {
		t.Run(tt.name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			cancel()
			uc := deleteRowsCall(func(got context.Context, project uuid.UUID, at time.Time, by uuid.UUID) (app.DeleteRowsResult, error) {
				if got != ctx || project != args.ProjectID || at != args.At || by != args.By {
					t.Error("lost arguments/context")
				}
				return app.DeleteRowsResult{Complete: tt.complete}, tt.err
			})
			worker := NewDeleteRowsWorker(uc, 45*time.Second)
			job := &river.Job[DeleteRowsArgs]{Args: args}
			if worker.Timeout(job) != 50*time.Second || NewDeleteRowsWorker(uc, time.Second).Timeout(job) != 6*time.Second {
				t.Fatal("timeout")
			}
			err := worker.Work(ctx, job)
			var snooze *river.JobSnoozeError
			switch {
			case tt.err != nil:
				if err != failure {
					t.Fatal(err)
				}
			case !tt.complete:
				if !errors.As(err, &snooze) || snooze.Duration != 0 {
					t.Fatalf("want snooze(0), got %v", err)
				}
			case err != nil:
				t.Fatal(err)
			}
			if declaration := DeleteRowsJob(uc, 45*time.Second); declaration.Worker == nil || declaration.Periodic != nil {
				t.Fatal(declaration)
			}
		})
	}
}

// insertCall is an Inserter that answers InsertTx with itself.
type insertCall func(context.Context, river.JobArgs, *river.InsertOpts) error

func (f insertCall) InsertTx(ctx context.Context, args river.JobArgs, opts *river.InsertOpts) error {
	return f(ctx, args, opts)
}

func (f insertCall) InsertManyTx(context.Context, []river.InsertManyParams) error {
	return errors.New("one job inserted as many")
}

// insertManyCall is an Inserter that answers InsertManyTx with itself.
type insertManyCall func(context.Context, []river.InsertManyParams) error

func (f insertManyCall) InsertTx(context.Context, river.JobArgs, *river.InsertOpts) error {
	return errors.New("a deletion inserted a job alone")
}

func (f insertManyCall) InsertManyTx(ctx context.Context, params []river.InsertManyParams) error {
	return f(ctx, params)
}

// The jobs carry each its project and the deletion's moment and actor, on the default queue with River's default
// attempts, inserted at once in the caller's context (its transaction); no job for no project.
func TestRowDeletionsEnqueue(t *testing.T) {
	ctx := t.Context()
	at := time.Date(2026, 10, 28, 1, 2, 3, 123456000, time.UTC)
	projects, by := []uuid.UUID{uuid.NewV7(), uuid.NewV7()}, uuid.NewV7()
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
			if want := map[string]any{"project_id": projects[n].String(), "at": at.Format(time.RFC3339Nano), "by": by.String()}; p.Args.Kind() != "planning.delete_rows" || !reflect.DeepEqual(payload, want) {
				t.Fatalf("job %d of kind %s: %v; want %v", n, p.Args.Kind(), payload, want)
			}
			if p.InsertOpts == nil || !reflect.DeepEqual(*p.InsertOpts, river.InsertOpts{Queue: "default"}) {
				t.Fatalf("job %d opts=%+v", n, p.InsertOpts)
			}
		}
		return failure
	}))
	if err := q.Enqueue(ctx, projects, at, by); !errors.Is(err, failure) || calls != 1 {
		t.Fatalf("Enqueue=%v calls=%d; want the inserter's failure once", err, calls)
	}
	if err := q.Enqueue(ctx, nil, at, by); err != nil || calls != 1 {
		t.Fatalf("Enqueue of none = %v after %d calls; want no insert", err, calls)
	}
}
