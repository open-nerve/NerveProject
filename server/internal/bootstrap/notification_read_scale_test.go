package bootstrap

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The inbox of the reads at scale: longInbox notifications of bob's in
// acme, each beside those of longInboxOthers other accounts, as fan-outs
// write them; all unread, none archived or snoozed, but the oldest, of which
// longInboxOldest each are mentions, archived and snoozed.
const (
	longInbox       = 50_000
	longInboxOthers = 19
	longInboxOldest = 10
)

// longInboxRead bounds the 95th percentile of each read of that inbox, of
// longInboxReads: the page asks for the unread counts at every visit and
// once a minute.
const (
	longInboxRead  = 50 * time.Millisecond
	longInboxReads = 40
)

// TestReadingALongInbox measures, through the app, the reads of an inbox
// with many times the notifications a page shows: the unread counts, which
// count them all, and the first page of each list the inbox has. The lists
// of few of the rows, all of them old, are what an index has to find: the
// newest come first, so a walk of the inbox passes over everything else to
// know that there are no more. Last it marks all of them read.
func TestReadingALongInbox(t *testing.T) {
	alone(t, timesItself)
	dir := measuredScale(t)
	t.Log("long inbox evidence:", dir)
	db := pgtest.NewDatabase(t)
	var effective config.Config
	w := newIssueWorldOn(t, db, openPool(t, db), func(c *config.Config) {
		backlogProduction(c)
		effective = *c
	})
	waitForStartupRuns(t, w.pool)
	environment := scaleEnvironment(t, w, effective)
	environment["seed_version"] = fmt.Sprintf("long-inbox-v1: %d notifications of bob's beside %d others' each, the oldest %d each mentions, archived, snoozed", longInbox, longInboxOthers, longInboxOldest)
	environment["measurement"] = "the reads of one account through the intact app, one after the other, after a VACUUM ANALYZE as autovacuum does"
	item := w.newWorkItemIn(t, w.web, `{"name":"Item"}`)
	for _, sql := range []string{
		fmt.Sprintf(`INSERT INTO users (id, email, password, display_name)
			SELECT uuidv7(), 'reader' || n || '@example.com', 'x', 'Reader ' || n FROM generate_series(1, %d) AS n`, longInboxOthers),
		fmt.Sprintf(`INSERT INTO notifications (id, workspace_id, project_id, receiver_id, issue_id, issue_created_by_id, sender, data, event_id, change_seq,
			archived_at, snoozed_till, created_at, updated_at)
			SELECT uuidv7(), i.workspace_id, i.project_id, r.id, i.id, i.created_by_id, CASE WHEN n <= %[2]d THEN 'mentioned' ELSE 'subscribed' END,
				jsonb_build_object('issue', jsonb_build_object('id', i.id, 'name', repeat('Name ', 20), 'sequence_id', 1, 'identifier', 'WEB', 'state_name', 'Todo',
					'state_group', 'unstarted'), 'change', jsonb_build_object('field', 'comment', 'verb', 'created', 'excerpt', repeat('Text ', 30))),
				gen_random_uuid(), 0, CASE WHEN n BETWEEN %[2]d + 1 AND 2 * %[2]d THEN now() END,
				CASE WHEN n BETWEEN 2 * %[2]d + 1 AND 3 * %[2]d THEN now() + interval '1 day' END,
				now() - make_interval(mins => %[1]d - n), now()
			FROM generate_series(1, %[1]d) AS n, issues i, users r
			WHERE i.id = '%[3]s' AND (r.email LIKE 'reader%%' OR r.id = '%[4]s') ORDER BY n, r.id`, longInbox, longInboxOldest, item, w.ids["bob"]),
		"VACUUM (ANALYZE) notifications",
	} {
		if _, err := w.pool.Exec(t.Context(), sql); err != nil {
			t.Fatal(err)
		}
	}
	listEvidence(t, dir, "long-inbox-environment", environment)

	const inbox = "/api/v0/workspaces/acme/notifications"
	var counts struct {
		All      int `json:"all"`
		Mentions int `json:"mentions"`
	}
	decodeAnswer(t, w.send(t, "bob", http.MethodGet, inbox+"/unread-count", "", http.StatusOK), &counts)
	if counts.All != longInbox-3*longInboxOldest || counts.Mentions != longInboxOldest {
		t.Fatalf("unread counts %+v; want %d and %d", counts, longInbox-3*longInboxOldest, longInboxOldest)
	}
	times := map[string]map[string]float64{}
	for name, read := range map[string]struct {
		path string
		rows int
	}{
		"unread-count": {"/unread-count", -1}, "all": {"", 50}, "mentions": {"?tab=mentions", longInboxOldest},
		"archived": {"?archived=true", longInboxOldest}, "snoozed": {"?snoozed=true", longInboxOldest},
	} {
		took := make([]time.Duration, longInboxReads)
		for n := range took {
			start := time.Now()
			answer := w.send(t, "bob", http.MethodGet, inbox+read.path, "", http.StatusOK)
			took[n] = time.Since(start)
			var page struct{ Data []struct{} }
			if read.rows >= 0 {
				decodeAnswer(t, answer, &page)
				if len(page.Data) != read.rows {
					t.Fatalf("%s: %d notifications, want %d", name, len(page.Data), read.rows)
				}
			}
		}
		slices.Sort(took)
		p95 := took[longInboxReads*95/100]
		times[name] = map[string]float64{"median_ms": milliseconds(median(took)), "p95_ms": milliseconds(p95)}
		if p95 > longInboxRead {
			t.Errorf("%s: 95th percentile %v, want at most %v", name, p95, longInboxRead)
		}
	}
	start := time.Now()
	w.send(t, "bob", http.MethodPost, inbox+"/mark-all-read", "{}", http.StatusOK)
	times["mark-all-read"] = map[string]float64{"ms": milliseconds(time.Since(start))}
	listEvidence(t, dir, "long-inbox-reads", times)
	t.Logf("long inbox of %d: %v", longInbox, times)
}
