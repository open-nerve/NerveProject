package bootstrap

import (
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

// oneWorkerWorld is an issue world whose webhook queue has one worker (jobs.webhook_workers), so that its deliveries
// are attempted one at a time, and one held at its receiver holds the others, inserted meanwhile, unattempted: those
// of its webhook behind it in its chain, the other webhooks' chains refused their workspace's one slot (M8 P2d spec
// R2, R5).
func oneWorkerWorld(t *testing.T) issueWorld {
	t.Helper()
	return newIssueWorldWith(t, func(c *config.Config) { c.Jobs.WebhookWorkers = 1 })
}

// heldReceiver is a receiver that holds the first request it is sent until release is called, and answers each 200;
// release is called when the test ends at the latest, so that closing the receiver waits for no request.
func heldReceiver(t *testing.T) (*receiver, func()) {
	t.Helper()
	held := make(chan struct{})
	var once sync.Once
	release := func() { once.Do(func() { close(held) }) }
	r := newReceiver(t, func(_ received, before int) (int, []byte) {
		if before == 0 {
			<-held
		}
		return http.StatusOK, nil
	})
	t.Cleanup(release)
	return r, release
}

// sentAbout are the requests r was sent by "<type> <data's id>".
func sentAbout(t *testing.T, r *receiver) map[string]sentEvent {
	t.Helper()
	out := map[string]sentEvent{}
	for _, e := range eventsOf(t, r) {
		id := dataOf(t, e)["id"]
		if id == nil {
			id = dataOf(t, e)["webhook_id"]
		}
		out[fmt.Sprintf("%s %v", e.Type, id)] = e
	}
	return out
}

// goneAs checks that e's data is a gone resource's: the ids want names, no other field (M8 design 3.2).
func goneAs(t *testing.T, e sentEvent, want map[string]uuid.UUID) {
	t.Helper()
	got := map[string]uuid.UUID{}
	for field, v := range dataOf(t, e) {
		s, _ := v.(string)
		id, err := uuid.Parse(s)
		if err != nil {
			t.Errorf("%s's data has %s %v; want ids alone", e.Type, field, v)
		}
		got[field] = id
	}
	if !maps.Equal(got, want) {
		t.Errorf("%s's data %s; want %v alone", e.Type, e.Data, want)
	}
}

// The owner is delivered what he reads at the attempt and nothing more (M8 design 3.6's table, its negatives ① and ②;
// M8 P2c spec §2.13): walt, acme's admin and a guest of Web, which does not show its guests every work item
// (adminGuest), owns the webhook of acme taking the work items.
//   - ①: alice's work item, changed and then deleted, is delivered neither time, nor logged; his own, changed, is
//     delivered, and once deleted, as {id, project_id};
//   - ②: alice puts his work item under hers, Parent plan, then has it block Far plan of Lab, her private project
//     he is none of: his work item's two issue.updated name the parent and the other end by their ids alone, no
//     name and no number; the other end's issue.updated is not delivered.
//
// Every row ends; his receiver is sent his work item's four, each logged, his, and nothing of the others.
func TestWebhookDeliversOnlyWhatItsOwnerReads(t *testing.T) {
	t.Parallel()
	w := oneWorkerWorld(t)
	w.adminGuest(t)
	hers := w.newWorkItemIn(t, w.web, `{"name":"Hers"}`)
	parent := w.newWorkItemIn(t, w.web, `{"name":"Parent plan"}`)
	his := w.newWorkItemBy(t, "walt", w.web, `{"name":"His"}`)
	lab := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Lab","identifier":"LAB","network":0}`)
	far := w.newWorkItemIn(t, lab, `{"name":"Far plan"}`)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.newHook(t, "walt", "acme", fmt.Sprintf(`{"url":%q,"issue":true}`, r.url("/walt")))
	issue := func(id uuid.UUID) string { return "/api/v0/issues/" + id.String() }
	for _, write := range []struct {
		name, method, path, body string
		want                     int
	}{
		{"alice", http.MethodPatch, issue(hers), `{"name":"Hers 2"}`, http.StatusOK},
		{"alice", http.MethodDelete, issue(hers), "", http.StatusNoContent},
		{"alice", http.MethodPatch, issue(his), fmt.Sprintf(`{"parent_id":%q}`, parent), http.StatusOK},
		{"alice", http.MethodPost, issue(his) + "/relations", fmt.Sprintf(`{"relation_type":"blocking","issue_ids":[%q]}`, far), http.StatusCreated},
		{"walt", http.MethodPatch, issue(his), `{"name":"His 2"}`, http.StatusOK},
		{"walt", http.MethodDelete, issue(his), "", http.StatusNoContent},
	} {
		time.Sleep(insertNotifyGap)
		w.send(t, write.name, write.method, write.path, write.body, write.want)
	}
	awaitCompleted(t, w.pool, hook.ID)

	events := eventsOf(t, r)
	if len(events) != 4 {
		t.Fatalf("walt's receiver was sent %d requests %+v; want his work item's four", len(events), events)
	}
	for n, e := range events[:3] {
		if e.Type != "issue.updated" || dataOf(t, e)["id"] != his.String() {
			t.Errorf("request %d: %s of %v; want his work item's issue.updated", n, e.Type, dataOf(t, e)["id"])
		}
	}
	for n, want := range []struct {
		field string
		id    uuid.UUID
	}{{"parent", parent}, {"blocking", far}} {
		if c := events[n].Changes; len(c) != 1 || c[0].Field != want.field || c[0].NewID == nil || *c[0].NewID != want.id ||
			c[0].OldID != nil || c[0].OldValue != nil || c[0].NewValue != nil {
			t.Errorf("request %d's changes %+v; want %s, its new id %s alone", n, c, want.field, want.id)
		}
	}
	if events[3].Type != "issue.deleted" {
		t.Errorf("request 3: %s; want his work item's issue.deleted", events[3].Type)
	}
	goneAs(t, events[3], map[string]uuid.UUID{"id": his, "project_id": w.web})
	for n, got := range r.requests() {
		for _, other := range []string{"Hers", "Parent plan", "Far plan", "WEB-", "LAB-", hers.String(), lab.String()} {
			if strings.Contains(string(got.Body), other) {
				t.Errorf("request %d holds %s: %s", n, other, got.Body)
			}
		}
	}
	if logs := awaitLogs(t, w.pool, hook.ID, len(events)); len(logs) != len(events) ||
		slices.ContainsFunc(logs, func(l hookLog) bool { return l.OwnerID != w.ids["walt"] }) {
		t.Errorf("logged %+v; want the four sent, each walt's", logs)
	}
	payloadsLeakFree(t, r)
}

// A project's deletion (M8 design 3.6's table and its negative ③; M8 P2c spec §2.13, R7, R8): alice's webhook of
// acme taking every kind has its receiver hold her test delivery while the writes below are made, so that the queue's
// one worker attempts none of their deliveries before all are made; wanda's takes the projects.
//   - Web's work item, comment, cycle and module changed, then Web deleted: none of the four is delivered, nor
//     logged, though each was inserted, unattempted, before Web's deletion. Web's project.deleted is delivered,
//     {id}, to alice, its member, and to wanda, an admin of acme who is none of its members, Web public; so is Lab's,
//     private, to alice, its member, and to wanda, by her workspace role alone (R7).
//   - In Ops, a work item changed and then deleted, and its comment changed and then deleted, before their attempts,
//     are delivered gone: {id, project_id}, a comment's with issue_id; a cycle of Ops changed is delivered whole.
func TestWebhookAProjectsDeletionEndsItsQueuedEvents(t *testing.T) {
	t.Parallel()
	w := oneWorkerWorld(t)
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	item := w.newWorkItem(t)
	comment := w.newComment(t, "alice", item).ID
	cycle, module := w.newCycle(t, "alice", `{"name":"Sprint"}`), w.newModule(t, `{"name":"Launch"}`)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS")
	w.turnCyclesOn(t, ops)
	opsItem := w.newWorkItemIn(t, ops, `{"name":"Gone soon"}`)
	opsComment := w.newComment(t, "alice", opsItem).ID
	var opsCycle cycleAnswer
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+ops.String()+"/cycles", `{"name":"Ops sprint"}`, http.StatusCreated),
		&opsCycle)
	lab := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Lab","identifier":"LAB","network":0}`)
	r, release := heldReceiver(t)
	hook := w.hookTo(t, "acme", `"project":true,"issue":true,"cycle":true,"module":true,"issue_comment":true`, r)
	wandas := newReceiver(t, answers(http.StatusOK, ""))
	wanda := w.newHook(t, "wanda", "acme", fmt.Sprintf(`{"url":%q,"project":true}`, wandas.url("/wanda")))

	ping := w.pinged(t, "alice", hook.ID)
	r.await(t, 1)
	alice := func(method, path, body string, want int) { w.send(t, "alice", method, path, body, want) }
	alice(http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)
	alice(http.MethodPatch, commentPath(comment), `{"comment_html":"<p>After</p>"}`, http.StatusOK)
	alice(http.MethodPatch, "/api/v0/cycles/"+cycle.String(), `{"name":"Sprint 2"}`, http.StatusOK)
	alice(http.MethodPatch, "/api/v0/modules/"+module.String(), `{"name":"Launch 2"}`, http.StatusOK)
	alice(http.MethodPatch, commentPath(opsComment), `{"comment_html":"<p>After</p>"}`, http.StatusOK)
	alice(http.MethodDelete, commentPath(opsComment), "", http.StatusNoContent)
	alice(http.MethodPatch, "/api/v0/issues/"+opsItem.String(), `{"name":"Gone now"}`, http.StatusOK)
	alice(http.MethodDelete, "/api/v0/issues/"+opsItem.String(), "", http.StatusNoContent)
	alice(http.MethodPatch, "/api/v0/cycles/"+opsCycle.ID.String(), `{"name":"Ops sprint 2"}`, http.StatusOK)
	alice(http.MethodDelete, "/api/v0/projects/"+w.web.String(), "", http.StatusNoContent)
	alice(http.MethodDelete, "/api/v0/projects/"+lab.String(), "", http.StatusNoContent)
	queued := queuedRows(t, w.pool, hook.ID)
	if len(r.requests()) != 1 || len(queued) != 12 || slices.ContainsFunc(queued, func(row queuedRow) bool { return row.Attempts != 0 }) {
		t.Fatalf("while the test delivery is held: %d requests, rows %+v; want the test delivery's alone, its row and eleven, none tried yet",
			len(r.requests()), queued)
	}
	release()
	awaitCompleted(t, w.pool, hook.ID)
	awaitCompleted(t, w.pool, wanda.ID)

	sent := sentAbout(t, r)
	want := []string{"webhook.ping " + hook.ID.String(), "issue_comment.updated " + opsComment.String(), "issue_comment.deleted " + opsComment.String(),
		"issue.updated " + opsItem.String(), "issue.deleted " + opsItem.String(), "cycle.updated " + opsCycle.ID.String(),
		"project.deleted " + w.web.String(), "project.deleted " + lab.String()}
	if got := slices.Sorted(maps.Keys(sent)); len(r.requests()) != len(want) || !slices.Equal(got, slices.Sorted(slices.Values(want))) {
		t.Fatalf("alice's receiver was sent %d requests, %q; want %q", len(r.requests()), got, want)
	}
	for _, typ := range []string{"issue_comment.updated", "issue_comment.deleted"} {
		goneAs(t, sent[typ+" "+opsComment.String()], map[string]uuid.UUID{"id": opsComment, "project_id": ops, "issue_id": opsItem})
	}
	for _, typ := range []string{"issue.updated", "issue.deleted"} {
		goneAs(t, sent[typ+" "+opsItem.String()], map[string]uuid.UUID{"id": opsItem, "project_id": ops})
	}
	for _, project := range []uuid.UUID{w.web, lab} {
		goneAs(t, sent["project.deleted "+project.String()], map[string]uuid.UUID{"id": project})
	}
	if data := dataOf(t, sent["cycle.updated "+opsCycle.ID.String()]); data["name"] != "Ops sprint 2" || data["project_id"] != ops.String() {
		t.Errorf("Ops' cycle sent as %v; want it whole, renamed", data)
	}
	if logs := awaitLogs(t, w.pool, hook.ID, len(want)); len(logs) != len(want) || !slices.ContainsFunc(logs, func(l hookLog) bool {
		return l.DeliveryID == ping
	}) || slices.ContainsFunc(logs, func(l hookLog) bool { return l.OwnerID != w.ids["alice"] }) {
		t.Errorf("alice's webhook logged %+v; want the %d sent, the test delivery among them, each hers", logs, len(want))
	}
	wandaSent := sentAbout(t, wandas)
	for _, project := range []uuid.UUID{w.web, lab} {
		if e, ok := wandaSent["project.deleted "+project.String()]; !ok || len(wandas.requests()) != 2 {
			t.Errorf("wanda's receiver was sent %d requests, %v; want Web's and Lab's project.deleted", len(wandas.requests()), slices.Collect(maps.Keys(wandaSent)))
		} else {
			goneAs(t, e, map[string]uuid.UUID{"id": project})
		}
	}
	payloadsLeakFree(t, r)
	payloadsLeakFree(t, wandas)
}
