package postgresadapter_test

import (
	"context"
	"errors"
	"maps"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// byID are the reads and the locks of projects by their ids, one and many,
// and which locks of another transaction on a project they hold off.
var byID = map[string]struct {
	one       func(*postgresadapter.Store, context.Context, uuid.UUID) (app.ProjectFacts, bool, error)
	many      func(*postgresadapter.Store, context.Context, []uuid.UUID) (map[uuid.UUID]app.ProjectFacts, error)
	holdsOff  []string
	letsStand []string
}{
	"find":  {(*postgresadapter.Store).FindProject, (*postgresadapter.Store).FindProjects, nil, []string{"FOR UPDATE", "FOR NO KEY UPDATE", "FOR SHARE", "FOR KEY SHARE"}},
	"lock":  {(*postgresadapter.Store).LockProject, (*postgresadapter.Store).LockProjects, []string{"FOR UPDATE", "FOR NO KEY UPDATE", "FOR SHARE"}, []string{"FOR KEY SHARE"}},
	"share": {(*postgresadapter.Store).ShareProject, (*postgresadapter.Store).ShareProjects, []string{"FOR UPDATE", "FOR NO KEY UPDATE"}, []string{"FOR SHARE", "FOR KEY SHARE"}},
}

// factsWorld are projects whose facts differ in every column: Web, with a time
// zone, a default assignee and an archive policy, its cycles and views on; Ops
// of beta, archived, its modules and intake on; Plain, as it was created; and
// Gone, deleted, everything on.
type factsWorld struct {
	s                     *postgresadapter.Store
	pool                  *pgxpool.Pool
	acme, beta            uuid.UUID
	web, ops, plain, gone uuid.UUID
	facts                 map[uuid.UUID]app.ProjectFacts
}

func newFactsWorld(t *testing.T) factsWorld {
	t.Helper()
	s, pool := newStore(t)
	alice := newAccount(t, pool, "alice@corp.com")
	w := factsWorld{s: s, pool: pool, acme: newWorkspace(t, pool, "acme"), beta: newWorkspace(t, pool, "beta")}
	w.web, w.ops = newProject(t, s, w.acme, "Web", "WEB", alice), newProject(t, s, w.beta, "Ops", "OPS", alice)
	w.plain, w.gone = newProject(t, s, w.acme, "Plain", "PLAIN", alice), newProject(t, s, w.acme, "Gone", "GONE", alice)
	exec(t, pool, `UPDATE projects SET timezone = 'Asia/Shanghai', default_assignee_id = $2, archive_in = 7, cycle_view = true,
		issue_views_view = true WHERE id = $1`, w.web, alice)
	exec(t, pool, "UPDATE projects SET archived_at = $2, module_view = true, intake_view = true WHERE id = $1", w.ops, now)
	exec(t, pool, `UPDATE projects SET deleted_at = $2, cycle_view = true, module_view = true, issue_views_view = true, intake_view = true
		WHERE id = $1`, w.gone, now)
	w.facts = map[uuid.UUID]app.ProjectFacts{
		w.web: {ID: w.web, WorkspaceID: w.acme, Identifier: "WEB", Timezone: "Asia/Shanghai", DefaultAssigneeID: &alice, ArchiveIn: 7,
			CycleView: true, IssueViewsView: true},
		w.ops:   {ID: w.ops, WorkspaceID: w.beta, Identifier: "OPS", Archived: true, Timezone: "UTC", ModuleView: true, IntakeView: true},
		w.plain: {ID: w.plain, WorkspaceID: w.acme, Identifier: "PLAIN", Timezone: "UTC"},
	}
	typ := reflect.TypeFor[app.ProjectFacts]()
	for i := range typ.NumField() {
		if !slices.ContainsFunc(slices.Collect(maps.Values(w.facts)), func(f app.ProjectFacts) bool { return !reflect.ValueOf(f).Field(i).IsZero() }) {
			t.Fatalf("no project here has %s set: a statement that does not read it would not show", typ.Field(i).Name)
		}
	}
	return w
}

// inTx runs fn in a transaction of its own.
func inTx(t *testing.T, pool *pgxpool.Pool, fn func(ctx context.Context) error) {
	t.Helper()
	if err := postgres.NewTxManager(pool, 2*time.Second).WithinTx(context.Background(), fn); err != nil {
		t.Fatal(err)
	}
}

// Each of the reads and locks answers a project's facts, an archived one's and
// another workspace's too, one project alone and several alike, by their ids,
// each once though asked twice; a deleted project and an id of none are not
// found. It sends one statement whatever the number, and holds the project it
// answered, until its transaction ends, by its own lock and no stronger one: a
// read by none. A project it was not asked for is free, and so is the
// workspace's row.
func TestProjectsByID(t *testing.T) {
	for name, by := range byID {
		t.Run(name, func(t *testing.T) {
			w := newFactsWorld(t)
			store, trace := traced(t, w.pool)
			for id, want := range w.facts {
				trace.n.Store(0)
				if got, found, err := by.one(store, context.Background(), id); err != nil || !found || jsonOf(t, got) != jsonOf(t, want) {
					t.Errorf("one %s = %+v, %v, %v; want %+v", want.Identifier, got, found, err, want)
				}
				if n := trace.n.Load(); n != 1 {
					t.Errorf("one %s sent %d statements; want one", want.Identifier, n)
				}
			}
			for _, id := range []uuid.UUID{w.gone, uuid.NewV7()} {
				if got, found, err := by.one(store, context.Background(), id); err != nil || found || got != (app.ProjectFacts{}) {
					t.Errorf("one deleted, or none = %+v, %v, %v; want not found", got, found, err)
				}
			}
			for _, tt := range []struct {
				name      string
				ids, want []uuid.UUID
			}{
				{"Ops, Gone, none, and Web twice", []uuid.UUID{w.ops, w.gone, uuid.NewV7(), w.web, w.web}, []uuid.UUID{w.ops, w.web}},
				{"Gone and none", []uuid.UUID{w.gone, uuid.NewV7()}, nil},
				{"no ids", nil, nil},
				{"an empty list", []uuid.UUID{}, nil},
			} {
				t.Run(tt.name, func(t *testing.T) {
					want := map[uuid.UUID]app.ProjectFacts{}
					for _, id := range tt.want {
						want[id] = w.facts[id]
					}
					trace.n.Store(0)
					if got, err := by.many(store, context.Background(), tt.ids); err != nil || jsonOf(t, got) != jsonOf(t, want) {
						t.Errorf("many %s = %+v, %v; want %+v", tt.name, got, err, want)
					}
					if n := trace.n.Load(); n != 1 {
						t.Errorf("many %s sent %d statements; want one", tt.name, n)
					}
				})
			}
			held := func(what string) {
				for _, lock := range by.holdsOff {
					if !waits(t, w.pool, w.web, lock) {
						t.Errorf("%s: a %s of Web does not wait", what, lock)
					}
				}
				for _, lock := range by.letsStand {
					if waits(t, w.pool, w.web, lock) {
						t.Errorf("%s: a %s of Web waits", what, lock)
					}
				}
				if waits(t, w.pool, w.plain, "FOR UPDATE") || waits(t, w.pool, w.gone, "FOR UPDATE") {
					t.Errorf("%s: Plain or Gone is held; want Web alone", what)
				}
				if pgtest.RowWaits(t, w.pool, "workspaces", w.acme, "FOR UPDATE") {
					t.Errorf("%s: the workspace's row is held", what)
				}
			}
			inTx(t, w.pool, func(ctx context.Context) error {
				_, _, err := by.one(w.s, ctx, w.web)
				held("one")
				return err
			})
			inTx(t, w.pool, func(ctx context.Context) error {
				_, err := by.many(w.s, ctx, []uuid.UUID{w.gone, w.web})
				held("many")
				return err
			})
			if waits(t, w.pool, w.web, "FOR UPDATE") {
				t.Error("after the transactions: Web is held; want it free")
			}
		})
	}
}

// They read in the transaction ctx carries: a project it wrote is read before
// it commits, and none once it is rolled back. A failed one is its error, not
// "not found".
func TestProjectsByIDInTheTransaction(t *testing.T) {
	for name, by := range byID {
		t.Run(name, func(t *testing.T) {
			w := newFactsWorld(t)
			made := uuid.NewV7()
			var inside app.ProjectFacts
			err := postgres.NewTxManager(w.pool, 2*time.Second).WithinTx(context.Background(), func(ctx context.Context) error {
				if err := w.s.CreateProject(ctx, app.ProjectRow{ID: made, WorkspaceID: w.acme, Name: "Made", Identifier: "MADE", Network: domain.NetworkPublic,
					Timezone: "UTC", CreatedBy: *w.facts[w.web].DefaultAssigneeID, Now: now}); err != nil {
					return err
				}
				var err error
				inside, _, err = by.one(w.s, ctx, made)
				return errors.Join(err, errors.New("roll back"))
			})
			if want := (app.ProjectFacts{ID: made, WorkspaceID: w.acme, Identifier: "MADE", Timezone: "UTC"}); err == nil || inside != want {
				t.Errorf("in the transaction: %+v, %v; want %+v", inside, err, want)
			}
			if got, found, err := by.one(w.s, context.Background(), made); err != nil || found {
				t.Errorf("after the rollback: %+v, %v, %v; want none", got, found, err)
			}
			cancelled, cancel := context.WithCancel(context.Background())
			cancel()
			if got, found, err := by.one(w.s, cancelled, w.web); !errors.Is(err, context.Canceled) || found || got != (app.ProjectFacts{}) {
				t.Errorf("one, cancelled: %+v, %v, %v; want context.Canceled", got, found, err)
			}
			if got, err := by.many(w.s, cancelled, []uuid.UUID{w.web, w.ops}); !errors.Is(err, context.Canceled) || got != nil {
				t.Errorf("many, cancelled: %+v, %v; want context.Canceled", got, err)
			}
		})
	}
}

// A lock that waited for a writer, which holds Web FOR NO KEY UPDATE, answers
// the project as the writer left it: Postgres reads the row's newest version
// after the wait. One deleted meanwhile is not found, or left out; a toggle or
// a policy is as it is now (M3 design 3.6, M4 design 3.5).
func TestAProjectsLockSeesTheWriteItWaitedFor(t *testing.T) {
	for writeName, write := range map[string]struct {
		sql   string
		found bool
		want  func(*app.ProjectFacts)
	}{
		"its deletion":           {"UPDATE projects SET deleted_at = $2 WHERE id = $1", false, func(*app.ProjectFacts) {}},
		"its views off":          {"UPDATE projects SET issue_views_view = false, updated_at = $2 WHERE id = $1", true, func(f *app.ProjectFacts) { f.IssueViewsView = false }},
		"its intake on":          {"UPDATE projects SET intake_view = true, updated_at = $2 WHERE id = $1", true, func(f *app.ProjectFacts) { f.IntakeView = true }},
		"another archive policy": {"UPDATE projects SET archive_in = 12, updated_at = $2 WHERE id = $1", true, func(f *app.ProjectFacts) { f.ArchiveIn = 12 }},
		"nothing it reads":       {"UPDATE projects SET updated_at = $2 WHERE id = $1", true, func(*app.ProjectFacts) {}},
	} {
		for _, name := range []string{"lock", "share"} {
			t.Run(name+" after "+writeName, func(t *testing.T) {
				w := newFactsWorld(t)
				want := map[uuid.UUID]app.ProjectFacts{w.plain: w.facts[w.plain]}
				if write.found {
					f := w.facts[w.web]
					write.want(&f)
					want[w.web] = f
				}
				writer, err := w.pool.Begin(pgtest.Soon(t))
				if err != nil {
					t.Fatal(err)
				}
				defer func() { _ = writer.Rollback(context.Background()) }()
				if _, err := writer.Exec(pgtest.Soon(t), write.sql, w.web, now); err != nil {
					t.Fatal(err)
				}
				type answer struct {
					locked map[uuid.UUID]app.ProjectFacts
					err    error
				}
				done := make(chan answer, 1)
				go func() {
					var a answer
					a.err = postgres.NewTxManager(w.pool, 5*time.Second).WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
						var err error
						a.locked, err = byID[name].many(w.s, ctx, []uuid.UUID{w.web, w.plain})
						return err
					})
					done <- a
				}()
				pgtest.WaitForLockWaitOn(t, w.pool, "projects", 5*time.Second)
				if err := writer.Commit(pgtest.Soon(t)); err != nil {
					t.Fatal(err)
				}
				select {
				case a := <-done:
					if a.err != nil || jsonOf(t, a.locked) != jsonOf(t, want) {
						t.Errorf("answered %+v, %v; want %+v", a.locked, a.err, want)
					}
				case <-time.After(10 * time.Second):
					t.Fatal("the lock did not end within 10s")
				}
			})
		}
	}
}
