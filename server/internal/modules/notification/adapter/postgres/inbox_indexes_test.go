package postgresadapter_test

import (
	"context"
	"maps"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// Each read of a long inbox goes by the index that is made for it, and reads no row of the table that it does not
// answer: the unread counts none at all, and the mentions, the archived and the snoozed ones, the oldest of the inbox,
// not the thousands of newer ones. Nothing else tells when one no longer does, for its answer stays the same: a
// condition written so that the planner cannot tell the index's rows from it, a column more in the counts, or a pool
// whose connections plan without the values. PostgreSQL's own counts of the scans tell it of the statement as it ran;
// EXPLAIN plans with the values whatever the pool's plan_cache_mode.
func TestEachReadOfALongInboxGoesByItsIndex(t *testing.T) {
	s, pool := newStore(t)
	w := newReadWorld(t, pool)
	const oldest = 10
	exec(t, pool, `INSERT INTO notifications (id, workspace_id, project_id, receiver_id, issue_id, sender, data, event_id, change_seq, archived_at,
			snoozed_till, created_at, updated_at)
		SELECT gen_random_uuid(), $1, $2, receiver, gen_random_uuid(), CASE WHEN n <= $5 THEN 'mentioned' ELSE 'subscribed' END,
			jsonb_build_object('issue', jsonb_build_object('name', repeat('Name ', 100)), 'change', '{}'::jsonb), gen_random_uuid(), 0, CASE WHEN n BETWEEN $5 + 1 AND 2 * $5 THEN $4::timestamptz END,
			CASE WHEN n BETWEEN 2 * $5 + 1 AND 3 * $5 THEN $4::timestamptz + interval '1 day' END, $4::timestamptz - make_interval(mins => 5000 - n), $4
		FROM generate_series(1, 5000) AS n, unnest($3::uuid[]) AS receiver`, w.workspace, w.project, []uuid.UUID{w.receiver, w.alice, w.carol}, now, oldest)
	// The counts pass by the table where its pages are marked visible to all, which VACUUM leaves for the next one while an
	// autovacuum's ANALYZE of the database is older than the rows.
	for start, marked := time.Now(), false; !marked; {
		exec(t, pool, "VACUUM (ANALYZE) notifications")
		if err := pool.QueryRow(context.Background(), "SELECT relallvisible = relpages FROM pg_class WHERE oid = 'notifications'::regclass").Scan(&marked); err != nil {
			t.Fatal(err)
		}
		if !marked && time.Since(start) > 30*time.Second {
			t.Fatal("the table's pages are not all visible after 30 s of VACUUMs")
		}
	}

	list := func(f domain.Filter) func(context.Context) error {
		return func(ctx context.Context) error {
			page, err := s.ListNotifications(ctx, app.ListRead{Inbox: w.inbox(), Filter: domain.ListFilter{Filter: f}, Limit: 51})
			if err == nil && len(page) != oldest {
				t.Errorf("%+v lists %d, want %d", f, len(page), oldest)
			}
			return err
		}
	}
	all, mentions := domain.TabSenders(domain.TabAll), domain.TabSenders(domain.TabMentions)
	for name, tt := range map[string]struct {
		read  func(context.Context) error
		index string
		rows  int64 // of the table
	}{
		"the unread counts": {func(ctx context.Context) error {
			_, err := s.CountUnread(ctx, app.UnreadRead{Inbox: w.inbox(), All: all, Mentions: mentions})
			return err
		}, "notifications_receiver_unread_idx", 0},
		"the mentions":     {list(domain.Filter{Senders: mentions}), "notifications_receiver_mentions_idx", oldest},
		"the archived":     {list(domain.Filter{Senders: all, Archived: true}), "notifications_receiver_archived_idx", oldest},
		"the snoozed ones": {list(domain.Filter{Senders: all, Snoozed: true}), "notifications_receiver_snoozed_idx", oldest},
	} {
		err := postgres.NewTxManager(pool, time.Second).WithinTx(context.Background(), func(ctx context.Context) error {
			before := inboxScans(t, ctx)
			if err := tt.read(ctx); err != nil {
				return err
			}
			got := inboxScans(t, ctx)
			for of, n := range before {
				got[of] -= n
			}
			maps.DeleteFunc(got, func(_ string, n int64) bool { return n == 0 })
			want := map[string]int64{tt.index: 1, "rows": tt.rows}
			maps.DeleteFunc(want, func(_ string, n int64) bool { return n == 0 })
			if !maps.Equal(got, want) {
				t.Errorf("%s: scanned %v, want %v", name, got, want)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}

// inboxScans are how many scans the transaction ctx carries has made of each index of notifications, by its name, and
// of the table as a whole, by its own; and, under "rows", how many of the table's rows it has fetched by the indexes.
func inboxScans(t *testing.T, ctx context.Context) map[string]int64 {
	t.Helper()
	tx, _ := postgres.Tx(ctx)
	scans := map[string]int64{}
	if err := tx.QueryRow(ctx, `WITH read AS (
			SELECT 'notifications'::regclass AS oid UNION ALL SELECT indexrelid FROM pg_index WHERE indrelid = 'notifications'::regclass)
		SELECT json_object_agg(name, n) FROM (SELECT oid::regclass::text AS name, pg_stat_get_xact_numscans(oid) AS n FROM read
			UNION ALL SELECT 'rows', sum(pg_stat_get_xact_tuples_fetched(oid)) FROM read)`).Scan(&scans); err != nil {
		t.Fatal(err)
	}
	return scans
}
