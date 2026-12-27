package postgresadapter_test

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

func TestActivityVisibilityQuery(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	actor, other := newAccount(t, pool, "actor@corp.com"), newAccount(t, pool, "other@corp.com")
	ws := newWorkspace(t, pool, "history")
	targetP := newProject(t, pool, ws, "TARGET")
	full := newProject(t, pool, ws, "FULL")
	own := newProject(t, pool, ws, "OWN")
	hiddenP := newProject(t, pool, ws, "HIDDEN")
	target, neighbor, visible, owned, foreign, hidden, missing := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	newIssue(t, pool, targetP, target, 1, actor)
	newIssue(t, pool, targetP, neighbor, 2, actor)
	newIssue(t, pool, full, visible, 1, other)
	newIssue(t, pool, own, owned, 1, actor)
	newIssue(t, pool, own, foreign, 2, other)
	newIssue(t, pool, hiddenP, hidden, 1, actor)
	// Historical issues and projects remain readable despite archival/soft deletion.
	exec(t, pool, "UPDATE issues SET deleted_at=$2,archived_at=$2 WHERE id=ANY($1::uuid[])", []uuid.UUID{visible, owned}, now)
	exec(t, pool, "UPDATE projects SET deleted_at=$2,archived_at=$2 WHERE id=ANY($1::uuid[])", []uuid.UUID{own.id}, now)
	projects := []app.VisibleProject{{ID: full.id}, {ID: own.id, OwnOnly: true}}
	add := func(field *string, old, new *uuid.UUID) uuid.UUID {
		t.Helper()
		id := uuid.NewV7()
		err := s.InsertActivities(ctx, []app.ActivityRow{{ID: id, WorkspaceID: ws, ProjectID: targetP.id, IssueID: target, ActorID: &actor, At: now, Activity: domain.Activity{Verb: "updated", Field: field, OldIdentifier: old, NewIdentifier: new}}})
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	want := []uuid.UUID{}
	for _, field := range []string{"parent", "relates_to", "duplicate", "blocked_by", "blocking"} {
		for _, pair := range [][2]*uuid.UUID{{&visible, &owned}, {nil, &visible}, {&owned, nil}, {nil, nil}} {
			want = append(want, add(&field, pair[0], pair[1]))
		}
		for _, invisible := range []uuid.UUID{foreign, hidden, missing} {
			add(&field, &invisible, &visible)
			add(&field, &visible, &invisible)
		}
	}
	// State, label, account and link identifiers are not issue references.
	for _, field := range []string{"state", "labels", "assignees", "link", "description"} {
		want = append(want, add(&field, &missing, &hidden))
	}
	want = append(want, add(nil, nil, nil))
	gone := add(nil, nil, nil)
	exec(t, pool, "UPDATE issue_activities SET deleted_at=$2 WHERE id=$1", gone, now)
	if err := s.InsertActivities(ctx, []app.ActivityRow{{ID: uuid.NewV7(), WorkspaceID: ws, ProjectID: targetP.id, IssueID: neighbor, ActorID: &actor, At: now, Activity: domain.Activity{Verb: "created"}}}); err != nil {
		t.Fatal(err)
	}
	slices.SortFunc(want, func(a, b uuid.UUID) int { return a.Compare(b) })
	rows, err := s.Activities(ctx, target, actor, projects, nil, 100)
	got := []uuid.UUID{}
	for _, r := range rows {
		got = append(got, r.ID)
		if r.WorkspaceID != ws || r.ProjectID != targetP.id || r.IssueID != target || r.ActorID == nil || *r.ActorID != actor || r.Activity.Verb != "updated" || !r.CreatedAt.Equal(now) || !r.UpdatedAt.Equal(now) {
			t.Fatal("row mapping", r)
		}
	}
	if err != nil || !slices.Equal(got, want) {
		t.Fatal("historical reference filtering", got, want, err)
	}
	// Every limit-one page must advance over hidden interleaved rows before LIMIT.
	got = nil
	var after *domain.RowCursor
	for n := 0; n < 100; n++ {
		rows, err = s.Activities(ctx, target, actor, projects, after, 1)
		if err != nil {
			t.Fatal(err)
		}
		if len(rows) == 0 {
			break
		}
		got = append(got, rows[0].ID)
		after = &domain.RowCursor{At: rows[0].CreatedAt, ID: rows[0].ID}
	}
	if !slices.Equal(got, want) {
		t.Fatal("filter must precede limit", got, want)
	}
	// Empty directory must deny every nonnull issue reference, even on a cursor request.
	rows, err = s.Activities(ctx, target, actor, nil, &domain.RowCursor{At: now, ID: want[0]}, 100)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rows {
		if r.Activity.Field != nil && slices.Contains([]string{"parent", "relates_to", "duplicate", "blocked_by", "blocking"}, *r.Activity.Field) && (r.Activity.OldIdentifier != nil || r.Activity.NewIdentifier != nil) {
			t.Fatal("cursor expanded authorization", r)
		}
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := s.Activities(cancelled, target, actor, nil, nil, 10); !errors.Is(err, context.Canceled) {
		t.Fatal("query error lost", err)
	}
}

// sentStatements counts the statements its pool's connections send.
type sentStatements struct{ n atomic.Int64 }

func (s *sentStatements) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	s.n.Add(1)
	return ctx
}

func (*sentStatements) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// A write's rows go in one statement however many they are, since it holds
// its project's lock meanwhile and a cycle's end or a transfer writes one
// for each of its work items; none for no rows. They are stored in their
// order, each with what it has: no value and an empty one are not the same,
// nor are the id of an account and nerve's own none.
func TestInsertActivitiesIsOneStatement(t *testing.T) {
	_, pool := newStore(t)
	ctx := context.Background()
	alice := newAccount(t, pool, "alice@corp.com")
	web := newProject(t, pool, newWorkspace(t, pool, "acme"), "WEB")
	item, other := uuid.NewV7(), uuid.NewV7()
	newIssue(t, pool, web, item, 1, alice)
	newIssue(t, pool, web, other, 2, alice)
	cycle := domain.Named{ID: uuid.NewV7(), Name: "Sprint 1"}
	row := func(issue uuid.UUID, by *uuid.UUID, at time.Time, a domain.Activity) app.ActivityRow {
		return app.ActivityRow{ID: uuid.NewV7(), WorkspaceID: web.workspace, ProjectID: web.id, IssueID: issue, Activity: a, ActorID: by, At: at}
	}
	each := []app.ActivityRow{
		row(item, &alice, now, domain.CreationActivity(nil)[0]),
		row(item, &alice, now, domain.CreationJoins(&cycle)[0]),
		row(other, &alice, now, domain.CycleLeft(cycle)),
		row(item, nil, now.Add(time.Hour), domain.AutoArchiveActivity()),
		row(other, &alice, now, domain.DescriptionActivity()),
	}
	// The rows' order is neither their ids' nor their moments'.
	slices.Reverse(each)
	var many []app.ActivityRow
	for range 300 {
		many = append(many, row(item, &alice, now, domain.CycleLeft(cycle)))
	}
	sent := &sentStatements{}
	config := pool.Config()
	config.ConnConfig.Tracer = sent
	traced, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(traced.Close)
	s := postgresadapter.New(traced)
	for _, tt := range []struct {
		name       string
		rows       []app.ActivityRow
		statements int64
	}{{"none", nil, 0}, {"one of each", each, 1}, {"three hundred", many, 1}} {
		t.Run(tt.name, func(t *testing.T) {
			exec(t, pool, "DELETE FROM issue_activities")
			sent.n.Store(0)
			if err := s.InsertActivities(ctx, tt.rows); err != nil {
				t.Fatal(err)
			}
			if n := sent.n.Load(); n != tt.statements {
				t.Errorf("%d statements for %d rows; want %d", n, len(tt.rows), tt.statements)
			}
			read, err := pool.Query(ctx, `SELECT id, workspace_id, project_id, issue_id, verb, field, old_value, new_value, old_identifier, new_identifier, comment,
			actor_id, created_at FROM issue_activities
			WHERE created_by_id IS NOT DISTINCT FROM actor_id AND updated_by_id IS NOT DISTINCT FROM actor_id AND updated_at = created_at ORDER BY ctid`)
			if err != nil {
				t.Fatal(err)
			}
			got, err := pgx.CollectRows(read, func(row pgx.CollectableRow) (r app.ActivityRow, err error) {
				a := &r.Activity
				err = row.Scan(&r.ID, &r.WorkspaceID, &r.ProjectID, &r.IssueID, &a.Verb, &a.Field, &a.OldValue, &a.NewValue, &a.OldIdentifier, &a.NewIdentifier,
					&a.Comment, &r.ActorID, &r.At)
				r.At = r.At.UTC()
				return r, err
			})
			if err != nil || len(got) != len(tt.rows) || len(got) > 0 && !reflect.DeepEqual(got, tt.rows) {
				t.Errorf("stored %+v, %v; want %+v", got, err, tt.rows)
			}
		})
	}
}
