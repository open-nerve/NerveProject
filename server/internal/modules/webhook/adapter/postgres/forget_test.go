package postgresadapter_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// rowsOf are the webhooks ids, each as text, in id order: what the
// deletion keeps, other columns than its stamp removed by drop.
func rowsOf(t *testing.T, pool *pgxpool.Pool, drop []string, ids ...uuid.UUID) []string {
	t.Helper()
	rows, err := pool.Query(context.Background(), "SELECT (to_jsonb(r) - coalesce($1::text[], '{}'))::text FROM webhooks AS r WHERE r.id = ANY($2) ORDER BY r.id",
		drop, ids)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	return got
}

// A workspace's deletion, as the workspace module publishes it, through
// the module's subscriber over the store in the publisher's transaction
// (M8 P2b spec §2.7, R12): the workspace's undeleted webhooks are deleted
// at the event's moment by its actor, who wrote none of them, every other
// column kept; one deleted before keeps its deletion, and another
// workspace's stays as it was. A deletion whose transaction rolls back
// after the subscriber leaves every webhook as it was: the store writes in
// the transaction the context carries, not on the pool.
func TestAWorkspacesDeletionForgetsItsWebhooks(t *testing.T) {
	s, pool := newStore(t)
	w := newWorld(t, pool)
	earlier := now.Add(-time.Hour)
	hookRow(t, pool, w, numberedID(1), w.workspace, nil)
	hookRow(t, pool, w, numberedID(2), w.workspace, nil)
	hookRow(t, pool, w, numberedID(3), w.workspace, &earlier)
	hookRow(t, pool, w, numberedID(4), w.other, nil)
	gone, kept := []uuid.UUID{numberedID(1), numberedID(2)}, []uuid.UUID{numberedID(3), numberedID(4)}
	stamp := []string{"deleted_at", "updated_at", "updated_by_id"}
	everything := append(slices.Clone(gone), kept...)
	unchanged, unstamped := rowsOf(t, pool, nil, everything...), rowsOf(t, pool, stamp, gone...)

	forget := app.NewForgetDeletedWorkspace(s)
	at := time.Date(2026, 12, 6, 10, 0, 0, 123456000, time.UTC)
	deletion := shared.Event{ID: uuid.NewV7(), Type: "workspace.deleted", OccurredAt: at, WorkspaceID: w.workspace, ActorID: &w.deleter,
		Entity: shared.EntityRef{Kind: "workspace", ID: w.workspace}}
	tx := postgres.NewTxManager(pool, 10*time.Second)
	refused := errors.New("the deletion refused at its commit")
	if err := tx.WithinTx(context.Background(), func(ctx context.Context) error {
		if err := forget.Handle(ctx, deletion); err != nil {
			return err
		}
		return refused
	}); !errors.Is(err, refused) {
		t.Fatalf("a refused deletion = %v; want %v", err, refused)
	}
	if got := rowsOf(t, pool, nil, everything...); !slices.Equal(got, unchanged) {
		t.Fatalf("after a refused deletion the webhooks\n%q\nwant them as they were\n%q", got, unchanged)
	}

	if err := tx.WithinTx(context.Background(), func(ctx context.Context) error { return forget.Handle(ctx, deletion) }); err != nil {
		t.Fatal(err)
	}
	var stamped int
	if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM webhooks WHERE id = ANY($1) AND deleted_at = $2 AND updated_at = $2 AND updated_by_id = $3",
		gone, at, w.deleter).Scan(&stamped); err != nil {
		t.Fatal(err)
	}
	if stamped != len(gone) {
		t.Errorf("%d of the workspace's %d undeleted webhooks deleted at %s by %s", stamped, len(gone), at, w.deleter)
	}
	if got := rowsOf(t, pool, stamp, gone...); !slices.Equal(got, unstamped) {
		t.Errorf("the deleted webhooks' other columns\n%q\nwant\n%q", got, unstamped)
	}
	if got, want := rowsOf(t, pool, nil, kept...), unchanged[len(gone):]; !slices.Equal(got, want) {
		t.Errorf("the one deleted before and another workspace's\n%q\nwant\n%q", got, want)
	}
}
