package bootstrap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// hookDelivery is a delivery of a webhook's, pending or logged: its id, its event's type and its resource's id, none
// for a test delivery.
type hookDelivery struct {
	ID       uuid.UUID
	Type     string
	Resource *uuid.UUID
}

// enqueued are the deliveries of the webhook hook not in seen, which takes them in: those its rows hold and those its
// log holds, read in one statement, one snapshot, so that a delivery made and ended meanwhile is in the one or the
// other (M8 P2d spec §2.8); a write's, inserted in its transaction, which has committed once the API answered. A
// logged delivery's resource is its request's data's id.
func enqueued(t *testing.T, w issueWorld, hook uuid.UUID, seen map[uuid.UUID]bool) []hookDelivery {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT id, event_type, resource_id FROM webhook_deliveries WHERE webhook_id = $1
		UNION SELECT delivery_id, event_type, (request_body::jsonb #>> '{data,id}')::uuid FROM webhook_logs WHERE webhook_id = $1 ORDER BY 1`, hook)
	if err != nil {
		t.Fatal(err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (d hookDelivery, err error) {
		return d, row.Scan(&d.ID, &d.Type, &d.Resource)
	})
	if err != nil {
		t.Fatal(err)
	}
	var got []hookDelivery
	for _, d := range all {
		if !seen[d.ID] {
			seen[d.ID], got = true, append(got, d)
		}
	}
	return got
}

// about is the deliveries' types and resources, sorted: "issue.updated <id>".
func about(deliveries []hookDelivery) []string {
	out := make([]string, len(deliveries))
	for i, d := range deliveries {
		out[i] = fmt.Sprintf("%s %s", d.Type, *d.Resource)
	}
	slices.Sort(out)
	return out
}

// readings are the relations of the work item item as the issue read API answers them to alice: the type it reads
// each by the other work item's id.
func (w issueWorld) readings(t *testing.T, item uuid.UUID) map[uuid.UUID]string {
	t.Helper()
	var list struct {
		Data []struct {
			Type  string `json:"relation_type"`
			Issue struct {
				ID uuid.UUID `json:"id"`
			} `json:"issue"`
		} `json:"data"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodGet, "/api/v0/issues/"+item.String()+"/relations", "", http.StatusOK), &list)
	out := map[uuid.UUID]string{}
	for _, r := range list.Data {
		out[r.Issue.ID] = r.Type
	}
	return out
}

// K3 (M8 design 3.1, M8 P2a spec §2.2, M8 P2c spec §2.12): alice's webhook of acme takes the work items, the cycles
// and the modules, made once Web is set up: Sprint, ended yesterday, with a and b, Next ahead, Old with o, Launch with
// f, a submission to the intake, c, d and e, g of Bug. Each write below inserts, in its transaction, the deliveries it
// says, and each is delivered once (the webhook's chain works them in turn, M8 P2d spec R2):
//   - Sprint's transfer to Next: a's and b's issue.updated, their cycles' ids; the submission accepted: its
//     issue.updated with intake and its state; a link made on c: c's, its URL; an attachment added to c and deleted: c's twice, the
//     attachment's id, no signed URL (M5-M8-04);
//   - c blocking d and e in one request: one issue.updated of c with two changes and one of d and of e, each change
//     named as the issue read API reads the relation from that work item (R5);
//   - Old deleted with o: cycle.deleted alone, and none after its rows are gone; Launch deleted with f: module.deleted
//     alone;
//   - Bug deleted from g, bob removed from Web, a reaction to c, a link of Launch: none.
func TestWebhookCascadesAreTheirWorkItemsUpdates(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) { c.Jobs.WebhookWorkers = 1 })
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	day := func(days int) string { return shanghaiDay(t, time.Now(), days) }
	sprint := w.newCycle(t, "alice", datesBody("Sprint", day(-10), day(1)))
	next := w.newCycle(t, "alice", datesBody("Next", day(5), day(10)))
	old := w.newCycle(t, "alice", `{"name":"Old"}`)
	launch := w.newModule(t, `{"name":"Launch"}`)
	in := func(name, more string) uuid.UUID {
		return w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":%q%s}`, name, more))
	}
	a, b := in("a", `,"cycle_id":"`+sprint.String()+`"`), in("b", `,"cycle_id":"`+sprint.String()+`"`)
	in("o", `,"cycle_id":"`+old.String()+`"`)
	in("f", `,"module_ids":["`+launch.String()+`"]`)
	c, d, e := in("c", ""), in("d", ""), in("e", "")
	in("g", `,"label_ids":["`+w.bug.String()+`"]`)
	w.send(t, "alice", http.MethodPatch, "/api/v0/cycles/"+sprint.String(), datesBody("Sprint", day(-10), day(-1)), http.StatusOK)
	submitted := w.submitted(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true,"cycle":true,"module":true`, r)

	seen := map[uuid.UUID]bool{}
	var all []hookDelivery
	var attachment uuid.UUID
	updated := func(items ...uuid.UUID) []string {
		var want []string
		for _, id := range items {
			want = append(want, "issue.updated "+id.String())
		}
		slices.Sort(want)
		return want
	}
	alice := func(method, path, body string, want int) { w.send(t, "alice", method, path, body, want) }
	steps := []struct {
		name  string
		write func()
		want  []string
	}{
		{"the transfer", func() { w.transfer(t, "alice", sprint, next) }, updated(a, b)},
		{"the triage", func() { w.triage(t, "alice", submitted, `{"status":"accepted"}`, http.StatusOK) }, updated(submitted)},
		{"the link", func() {
			alice(http.MethodPost, linksOf(c), `{"url":"http://169.254.169.254/spec"}`, http.StatusCreated)
		}, updated(c)},
		{"the attachment", func() {
			p := prepareAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", attachmentScope("issue", c), "plan.txt", "text/plain", 3)
			putAssetHTTP(t, w, p, []byte("abc"), http.StatusNoContent)
			assetAPICall(t, w, "alice", http.MethodPost, completeAssetPath(p.Asset.ID), `{}`, http.StatusOK)
			attachment = p.Asset.ID
		}, updated(c)},
		{"the attachment's deletion", func() {
			assetAPICall(t, w, "alice", http.MethodDelete, "/api/v0/assets/"+attachment.String(), "", http.StatusNoContent)
		}, updated(c)},
		{"the relations", func() {
			alice(http.MethodPost, "/api/v0/issues/"+c.String()+"/relations", fmt.Sprintf(`{"relation_type":"blocking","issue_ids":[%q,%q]}`, d, e),
				http.StatusCreated)
		}, updated(c, d, e)},
		{"Launch's link", func() {
			alice(http.MethodPost, "/api/v0/modules/"+launch.String()+"/links", `{"url":"http://169.254.169.254/plan"}`, http.StatusCreated)
		}, nil},
		{"Old's deletion", func() { alice(http.MethodDelete, "/api/v0/cycles/"+old.String(), "", http.StatusNoContent) }, []string{"cycle.deleted " + old.String()}},
		{"Launch's deletion", func() { alice(http.MethodDelete, "/api/v0/modules/"+launch.String(), "", http.StatusNoContent) }, []string{"module.deleted " + launch.String()}},
		{"Bug's deletion", func() { alice(http.MethodDelete, "/api/v0/labels/"+w.bug.String(), "", http.StatusNoContent) }, nil},
		{"bob's removal", func() {
			alice(http.MethodDelete, "/api/v0/project-members/"+projectMemberships(t, w.pool, w.ids["bob"], w.web)[0].String(), "", http.StatusNoContent)
		}, nil},
		{"the reaction", func() {
			alice(http.MethodPost, "/api/v0/issues/"+c.String()+"/reactions", `{"reaction":"128077"}`, http.StatusCreated)
		}, nil},
	}
	for _, s := range steps {
		got := enqueued(t, w, hook.ID, seen)
		if len(got) != 0 {
			t.Fatalf("before %s, deliveries %+v; want none", s.name, got)
		}
		s.write()
		got = enqueued(t, w, hook.ID, seen)
		if !slices.Equal(about(got), s.want) {
			t.Errorf("%s enqueued %q; want %q", s.name, about(got), s.want)
		}
		all = append(all, got...)
	}
	awaitSettled(t, w, "planning.delete_rows", "issue.crawl_link", "planning.crawl_link")
	if got := enqueued(t, w, hook.ID, seen); len(got) != 0 {
		t.Errorf("once the deletions' rows and the links' previews are done, deliveries %q; want none", about(got))
	}

	sent := map[string]received{}
	for _, got := range r.await(t, len(all)) {
		sent[got.Header.Get("X-Nerve-Delivery")] = got
	}
	awaitCompleted(t, w.pool, hook.ID)
	changes := map[string][]webhookdomain.Change{} // each delivery's, by its resource's id
	for _, j := range all {
		got, ok := sent[j.ID.String()]
		var body struct {
			Changes []webhookdomain.Change `json:"changes"`
		}
		if !ok || json.Unmarshal(got.Body, &body) != nil {
			t.Errorf("delivery %+v: no request, or not JSON; want one sent", j)
			continue
		}
		if strings.Contains(string(got.Body), "tag=") || strings.Contains(string(got.Body), "X-Amz-") {
			t.Errorf("delivery %+v sent a signed URL: %s", j, got.Body)
		}
		changes[j.Resource.String()] = append(changes[j.Resource.String()], body.Changes...)
	}
	if len(sent) != len(all) || len(r.requests()) != len(all) {
		t.Errorf("%d requests, %d deliveries; want one of each of the %d inserted", len(r.requests()), len(sent), len(all))
	}
	field := func(item uuid.UUID) []string {
		var out []string
		for _, ch := range changes[item.String()] {
			out = append(out, ch.Field)
		}
		return out
	}
	for item, want := range map[uuid.UUID][]string{a: {"cycles"}, b: {"cycles"}, submitted: {"intake", "state"}, c: {"link", "attachment", "attachment",
		"blocking", "blocking"}, d: {"blocked_by"}, e: {"blocked_by"}} {
		if got := field(item); !slices.Equal(got, want) {
			t.Errorf("the work item %s's changes %q; want %q", item, got, want)
		}
	}
	for item, others := range map[uuid.UUID][]uuid.UUID{c: {d, e}, d: {c}, e: {c}} {
		read := w.readings(t, item)
		for _, ch := range changes[item.String()] {
			if ch.NewID != nil && slices.Contains(others, *ch.NewID) && read[*ch.NewID] != ch.Field {
				t.Errorf("%s's change of its relation to %s is %q; the issue read API reads it %q", item, *ch.NewID, ch.Field, read[*ch.NewID])
			}
		}
		if len(read) != len(others) {
			t.Errorf("%s reads relations %v; want to %v", item, read, others)
		}
	}
}

// awaitSettled returns once no job of the kinds is pending, failing the test when one still is within 15 s.
func awaitSettled(t *testing.T, w issueWorld, kinds ...string) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		var pending int
		if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT count(*) FROM river_job WHERE kind = ANY($1)
			AND state NOT IN ('completed', 'cancelled', 'discarded')`, kinds).Scan(&pending); err != nil {
			t.Fatal(err)
		}
		if pending == 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("%d jobs of %q pending after 15s", pending, kinds)
		}
		time.Sleep(25 * time.Millisecond)
	}
}
