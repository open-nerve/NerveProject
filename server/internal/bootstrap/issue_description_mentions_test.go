package bootstrap

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// A save that sends the description back as it was answered writes nothing:
// not though it was stored with a block's id, which cleaning removes now,
// and mentions an account that is no member since.
func TestAnUnchangedDescriptionSaveWritesNothing(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	html := `<p data-id="block">Same</p>` + mentionHTML(w.ids["bob"])
	id := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Unchanged","description_html":%q}`, html))
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE issues SET description_html=$2 WHERE id=$1", id, html); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE project_members SET is_active=false WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"]); err != nil {
		t.Fatal(err)
	}
	tables := []string{"issues", "issue_mentions", "issue_subscribers", "issue_activities", "issue_description_versions"}
	before := map[string]string{}
	for _, table := range tables {
		before[table] = descriptionRows(t, w, table, id)
	}
	patchDescription(t, w, "alice", id, html)
	for _, table := range tables {
		if got := descriptionRows(t, w, table, id); got != before[table] {
			t.Errorf("%s = %s, want it as it was: %s", table, got, before[table])
		}
	}
}

func TestIssueDescriptionMembershipUsesVisibility(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.adminGuest(t)
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"guest_view_all_features":true}`, 200)
	id := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Visible","description_html":%q}`, mentionHTML(w.ids["walt"])))
	if got := queryIDs(t, w.pool, "SELECT subscriber_id FROM issue_subscribers WHERE issue_id=$1 ORDER BY subscriber_id", id); !slices.Contains(got, w.ids["walt"]) {
		t.Fatal("visible guest was not subscribed")
	}
}
