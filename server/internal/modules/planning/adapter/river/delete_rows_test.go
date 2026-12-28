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

	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// insertCall is an Inserter that answers InsertTx with itself.
type insertCall func(context.Context, river.JobArgs, *river.InsertOpts) error

func (insertCall) Enqueues(river.JobArgs) {}

func (f insertCall) InsertTx(ctx context.Context, args river.JobArgs, opts *river.InsertOpts) error {
	return f(ctx, args, opts)
}

func (f insertCall) InsertManyTx(context.Context, []river.InsertManyParams) error {
	return errors.New("one job inserted as many")
}

// insertManyCall is an Inserter that answers InsertManyTx with itself.
type insertManyCall func(context.Context, []river.InsertManyParams) error

func (insertManyCall) Enqueues(river.JobArgs) {}

func (f insertManyCall) InsertManyTx(ctx context.Context, params []river.InsertManyParams) error {
	return f(ctx, params)
}

// A deletion enqueues, at once and in its transaction, a job for each
// project it deleted, with the deletion's moment and account: the rows are
// deleted as of the request, not of the worker's run.
func TestDeleteRowsJobsOfADeletion(t *testing.T) {
	t.Parallel()
	at, by := time.Date(2026, 10, 28, 1, 2, 3, 123456000, time.UTC), uuid.NewV7()
	workspace, projects := uuid.NewV7(), []uuid.UUID{uuid.NewV7(), uuid.NewV7()}
	project := func(id uuid.UUID) rowdeletion.Deletion {
		return rowdeletion.Deletion{Scope: "project", Parent: id, At: at, By: by}
	}
	failed := errors.New("insert failed")
	for name, tt := range map[string]struct {
		of   shared.ParentDeletion
		want []rowdeletion.Deletion
	}{
		"a project":                    {shared.ParentDeletion{Projects: projects[:1], At: at, By: by}, []rowdeletion.Deletion{project(projects[0])}},
		"a workspace":                  {shared.ParentDeletion{WorkspaceID: workspace, Projects: projects, At: at, By: by}, []rowdeletion.Deletion{project(projects[0]), project(projects[1])}},
		"a workspace without projects": {shared.ParentDeletion{WorkspaceID: workspace, At: at, By: by}, nil},
	} {
		t.Run(name, func(t *testing.T) {
			var got []rowdeletion.Deletion
			err := EnqueueDeleteRows(insertManyCall(func(ctx context.Context, params []river.InsertManyParams) error {
				if ctx != t.Context() {
					t.Errorf("not in the caller's context: ctx = %+v", ctx)
				}
				for _, p := range params {
					if p.Args.Kind() != "planning.delete_rows" {
						t.Errorf("a job of kind %s", p.Args.Kind())
					}
					got = append(got, asDecoded(t, p.Args.(DeleteRowsArgs)))
				}
				return failed
			}))(t.Context(), tt.of)
			if (len(tt.want) > 0) != errors.Is(err, failed) || !reflect.DeepEqual(got, tt.want) {
				t.Errorf("enqueued %+v, %v, want %+v and the insert's failure", got, err, tt.want)
			}
		})
	}
}

// asDecoded is what the worker is told to delete: args as River stores them,
// its project, moment and account and nothing else, read back.
func asDecoded(t *testing.T, args DeleteRowsArgs) rowdeletion.Deletion {
	t.Helper()
	raw, err := json.Marshal(args)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	var back DeleteRowsArgs
	if err := errors.Join(json.Unmarshal(raw, &fields), json.Unmarshal(raw, &back)); err != nil {
		t.Fatal(err)
	}
	d := back.Deletion()
	want := map[string]any{"project_id": d.Parent.String(), "at": d.At.Format(time.RFC3339Nano), "by": d.By.String()}
	if !reflect.DeepEqual(fields, want) {
		t.Errorf("a job's arguments %v, want %v", fields, want)
	}
	return d
}
