package bootstrap

import (
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// K8's management half (M8 design 2, 4.3; M8 P2b spec §2.11): the 60-day
// purge, newPurgeDeleted with the webhook module's Purger, on a business
// clock 59 and then 61 days after a webhook's deletion. At 59 days every
// row stays; at 61 the one deleted then is gone, physically, while one
// undeleted and one deleted two days later, 59 days before, stay. The
// deletion's instant is relative to the real clock, the purge's to its
// own (the P1b date rule). The app's wiring of the step is
// TestPurgeCatalogCoversTablesAndIncomingKeys's and
// TestPurgeDeletedRunsWithRuntimeRole's (spec §2.7).
func TestAWebhookIsPurgedSixtyDaysAfterItsDeletion(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	owner, workspace := uuid.NewV7(), uuid.NewV7()
	for _, seed := range []struct {
		sql  string
		args []any
	}{
		{"INSERT INTO users (id, email, password, display_name) VALUES ($1, 'purge@example.com', 'x', 'Purge')", []any{owner}},
		{"INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Purge', 'purge')", []any{workspace}},
	} {
		if _, err := pool.Exec(pgtest.Soon(t), seed.sql, seed.args...); err != nil {
			t.Fatal(err)
		}
	}
	for range 3 {
		seedWebhook(t, pool, workspace, owner)
	}
	var hooks []uuid.UUID
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT array_agg(id ORDER BY id) FROM webhooks WHERE workspace_id = $1", workspace).Scan(&hooks); err != nil {
		t.Fatal(err)
	}
	deleted := time.Now().UTC().Truncate(time.Microsecond).Add(-61 * 24 * time.Hour)
	aged, young, live := hooks[0], hooks[1], hooks[2]
	for id, at := range map[uuid.UUID]time.Time{aged: deleted, young: deleted.Add(2 * 24 * time.Hour)} {
		if tag, err := pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET deleted_at = $2, updated_at = $2 WHERE id = $1", id, at); err != nil ||
			tag.RowsAffected() != 1 {
			t.Fatalf("deleting %s at %s: %d rows, %v", id, at, tag.RowsAffected(), err)
		}
	}
	remaining := func(t *testing.T) map[uuid.UUID]bool {
		t.Helper()
		var ids []uuid.UUID
		if err := pool.QueryRow(pgtest.Soon(t), "SELECT coalesce(array_agg(id), '{}') FROM webhooks").Scan(&ids); err != nil {
			t.Fatal(err)
		}
		left := map[uuid.UUID]bool{}
		for _, id := range ids {
			left[id] = true
		}
		return left
	}
	for _, run := range []struct {
		name string
		days int
		gone bool
	}{{"59 days after its deletion", 59, false}, {"61 days after its deletion", 61, true}} {
		t.Run(run.name, func(t *testing.T) {
			purge := newPurgeDeleted([]purgeModule{{"webhook", webhook.Provide(pool, webhook.Scheduling{}).Purger}}, clockAt(deleted.Add(time.Duration(run.days)*24*time.Hour)),
				time.Now, 60*24*time.Hour, 2, 10*time.Second)
			if _, err := drainPurge(purge, pgtest.Soon(t)); err != nil {
				t.Fatal(err)
			}
			left, want := remaining(t), 3
			if run.gone {
				want = 2
			}
			if left[aged] == run.gone || !left[young] || !left[live] || len(left) != want {
				t.Errorf("left %v; want %s gone %t, %s deleted 59 days before and %s undeleted kept", left, aged, run.gone, young, live)
			}
		})
	}
}
