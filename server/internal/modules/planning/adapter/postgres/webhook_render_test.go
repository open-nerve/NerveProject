package postgresadapter_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// A webhook render's rows (M8 P2c spec 2.9): a cycle's and a module's workspace, project and creator, archived or
// not, deleted or not, and whether it is deleted. One whose project is deleted is still read: the Authorizer, not
// the row, refuses it. One not there, purged too, is not found.
func TestWebhookPlanningRows(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	live, shelved, gone, far := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	cycle(t, pool, w, w.web, live, nil)
	cycle(t, pool, w, w.web, shelved, nil)
	cycle(t, pool, w, w.web, gone, &now)
	cycle(t, pool, w, w.ops, far, nil)
	exec(t, pool, "UPDATE cycles SET archived_at = $2 WHERE id = $1", shelved, now)
	exec(t, pool, "UPDATE projects SET deleted_at = $2 WHERE id = $1", w.ops, now)
	mod, deletedMod, unknownMod := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	exec(t, pool, `INSERT INTO modules (id, workspace_id, project_id, name, created_by_id, deleted_at) VALUES ($1, $4, $5, 'Auth', $6, NULL),
		($2, $4, $5, 'Old', $6, $7), ($3, $4, $5, 'Orphan', NULL, NULL)`, mod, deletedMod, unknownMod, w.workspace, w.web, w.by, now)
	check := func(name string, r app.WebhookRow, found bool, err error, want app.WebhookRow, wantFound bool) {
		t.Helper()
		if err != nil || found != wantFound || !samePlanningRow(r, want) {
			t.Errorf("%s: row = %+v, %t, %v; want %+v, %t", name, r, found, err, want, wantFound)
		}
	}
	at := func(project uuid.UUID, creator *uuid.UUID, deleted bool) app.WebhookRow {
		return app.WebhookRow{WorkspaceID: w.workspace, ProjectID: project, CreatedByID: creator, Deleted: deleted}
	}
	for _, c := range []struct {
		name string
		id   uuid.UUID
		want app.WebhookRow
	}{
		{"live cycle", live, at(w.web, &w.by, false)},
		{"archived cycle", shelved, at(w.web, &w.by, false)},
		{"deleted cycle", gone, at(w.web, &w.by, true)},
		{"cycle of a deleted project", far, at(w.ops, &w.by, false)},
	} {
		r, found, err := s.WebhookCycleRow(ctx, c.id)
		check(c.name, r, found, err, c.want, true)
	}
	r, found, err := s.WebhookCycleRow(ctx, uuid.NewV7())
	check("cycle not there", r, found, err, app.WebhookRow{}, false)
	for _, c := range []struct {
		name string
		id   uuid.UUID
		want app.WebhookRow
	}{
		{"live module", mod, at(w.web, &w.by, false)},
		{"deleted module", deletedMod, at(w.web, &w.by, true)},
		{"module of a creator not known", unknownMod, at(w.web, nil, false)},
	} {
		r, found, err := s.WebhookModuleRow(ctx, c.id)
		check(c.name, r, found, err, c.want, true)
	}
	r, found, err = s.WebhookModuleRow(ctx, live)
	check("module not there", r, found, err, app.WebhookRow{}, false)
}

// The rows are read in the transaction ctx carries (M8 P2c spec R6, re-106 m6): in a read-only snapshot, a cycle and
// a module deleted by another transaction since are read as the snapshot has them, undeleted.
func TestWebhookPlanningRowsReadInTheTransactionCtxCarries(t *testing.T) {
	s, pool := newStore(t)
	w := newWorld(t, pool)
	c, m := uuid.NewV7(), uuid.NewV7()
	cycle(t, pool, w, w.web, c, nil)
	exec(t, pool, "INSERT INTO modules (id, workspace_id, project_id, name) VALUES ($1, $2, $3, 'Auth')", m, w.workspace, w.web)
	snapshot := postgres.NewTxManager(pool, 5*time.Second, postgres.ReadOnlySnapshot())
	err := snapshot.WithinTx(context.Background(), func(ctx context.Context) error {
		undeleted := func(when string) {
			t.Helper()
			if r, found, err := s.WebhookCycleRow(ctx, c); err != nil || !found || r.Deleted {
				t.Errorf("%s: cycle %+v, %t, %v; want undeleted, as the snapshot has it", when, r, found, err)
			}
			if r, found, err := s.WebhookModuleRow(ctx, m); err != nil || !found || r.Deleted {
				t.Errorf("%s: module %+v, %t, %v; want undeleted, as the snapshot has it", when, r, found, err)
			}
		}
		undeleted("first read")
		exec(t, pool, "UPDATE cycles SET deleted_at = $2 WHERE id = $1", c, now)
		exec(t, pool, "UPDATE modules SET deleted_at = $2 WHERE id = $1", m, now)
		undeleted("after another transaction deleted them")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if r, _, err := s.WebhookModuleRow(context.Background(), m); err != nil || !r.Deleted {
		t.Fatalf("after the snapshot: %+v, %v; want deleted", r, err)
	}
}

// samePlanningRow reports whether a and b are the same row, their creators compared by value.
func samePlanningRow(a, b app.WebhookRow) bool {
	ca, cb := a.CreatedByID, b.CreatedByID
	a.CreatedByID, b.CreatedByID = nil, nil
	return a == b && (ca == nil) == (cb == nil) && (ca == nil || *ca == *cb)
}
