package bootstrap

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// externalWrite is a write delivered as one event of the external type typ.
type externalWrite struct {
	typ   string
	write func()
}

// externalWrites are a write of each of the 23 external types in turn (M8 design 3.1), alice's through the API on Web,
// whose cycles and modules are on, and on a project of her own, Ops, but for issue.archived, nerve's own
// (nervesArchive): a work item made in Done, renamed, commented on, the comment changed and deleted, archived,
// unarchived and deleted; a cycle made a draft, given past days, archived, unarchived and deleted; a module made,
// completed, archived, unarchived and deleted; Ops made, renamed, archived, unarchived and deleted.
func externalWrites(t *testing.T, w issueWorld) []externalWrite {
	var item, comment, cycle, module, ops uuid.UUID
	alice := func(method, path, body string, want int) { w.send(t, "alice", method, path, body, want) }
	day := func(days int) string { return shanghaiDay(t, time.Now(), days) }
	issue := func() string { return "/api/v0/issues/" + item.String() }
	cyclePath := func() string { return "/api/v0/cycles/" + cycle.String() }
	modulePath := func() string { return "/api/v0/modules/" + module.String() }
	project := func() string { return "/api/v0/projects/" + ops.String() }
	return []externalWrite{
		{"issue.created", func() { item = w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Ship","state_id":%q}`, w.done)) }},
		{"issue.updated", func() { alice(http.MethodPatch, issue(), `{"name":"Shipped"}`, http.StatusOK) }},
		{"issue_comment.created", func() { comment = w.newComment(t, "alice", item).ID }},
		{"issue_comment.updated", func() {
			alice(http.MethodPatch, commentPath(comment), `{"comment_html":"<p>After</p>"}`, http.StatusOK)
		}},
		{"issue_comment.deleted", func() { alice(http.MethodDelete, commentPath(comment), "", http.StatusNoContent) }},
		{"issue.archived", func() { nervesArchive(t, w, item) }},
		{"issue.unarchived", func() { alice(http.MethodPost, issue()+"/unarchive", "", http.StatusOK) }},
		{"issue.deleted", func() { alice(http.MethodDelete, issue(), "", http.StatusNoContent) }},
		{"cycle.created", func() { cycle = w.newCycle(t, "alice", `{"name":"Past"}`) }},
		{"cycle.updated", func() { alice(http.MethodPatch, cyclePath(), datesBody("Past", day(-10), day(-3)), http.StatusOK) }},
		{"cycle.archived", func() { alice(http.MethodPost, cyclePath()+"/archive", "", http.StatusOK) }},
		{"cycle.unarchived", func() { alice(http.MethodPost, cyclePath()+"/unarchive", "", http.StatusOK) }},
		{"cycle.deleted", func() { alice(http.MethodDelete, cyclePath(), "", http.StatusNoContent) }},
		{"module.created", func() { module = w.newModule(t, `{"name":"Launch"}`) }},
		{"module.updated", func() { alice(http.MethodPatch, modulePath(), `{"status":"completed"}`, http.StatusOK) }},
		{"module.archived", func() { alice(http.MethodPost, modulePath()+"/archive", "", http.StatusOK) }},
		{"module.unarchived", func() { alice(http.MethodPost, modulePath()+"/unarchive", "", http.StatusOK) }},
		{"module.deleted", func() { alice(http.MethodDelete, modulePath(), "", http.StatusNoContent) }},
		{"project.created", func() { ops = createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS") }},
		{"project.updated", func() { alice(http.MethodPatch, project(), `{"name":"Operations"}`, http.StatusOK) }},
		{"project.archived", func() { alice(http.MethodPost, project()+"/archive", "", http.StatusOK) }},
		{"project.unarchived", func() { alice(http.MethodPost, project()+"/unarchive", "", http.StatusOK) }},
		{"project.deleted", func() { alice(http.MethodDelete, project(), "", http.StatusNoContent) }},
	}
}

// nervesArchive is nerve's own archiving of item, in Done, by the auto-archive (webhook_enqueue_test.go's): run at a
// business moment 20 days ahead, Web archiving after a month and item last changed 40 days before it, its events
// published by the app's subscribers. The same run, refused by a subscriber after them, comes first and rolls back
// with all it enqueued (M8 P2c spec §2.12).
func nervesArchive(t *testing.T, w issueWorld, item uuid.UUID) {
	t.Helper()
	at := time.Now().Add(20 * 24 * time.Hour).UTC().Truncate(time.Microsecond)
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE issues SET updated_at = $2 WHERE id = $1", item, at.Add(-40*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE projects SET archive_in = 1 WHERE id = $1", w.web); err != nil {
		t.Fatal(err)
	}
	refused := errors.New("refused after the subscribers")
	refuse := shared.EventSubscriber{Name: "refuse", Types: []string{"issue.archived"},
		Handle: func(context.Context, shared.Event) error { return refused }}
	if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w, refuse)).Execute(pgtest.Soon(t)); !errors.Is(err, refused) {
		t.Fatalf("the refused archiving = %d, %v; want its refusal", n, err)
	}
	if n, err := autoArchiveOn(w, clocktest.At(at), appPublisher(t, w)).Execute(pgtest.Soon(t)); err != nil || n != 1 {
		t.Fatalf("nerve's archiving = %d, %v; want the work item alone", n, err)
	}
}

// insertNotifyGap paces the writes whose deliveries a test awaits in turn: River's inserter tells the webhook queue's
// workers of a job it inserts only when it told them of none in the 100 ms before (its FetchCooldown,
// river@v0.47.0/client.go:865, internal/notifylimiter); a job inserted sooner waits for their next poll, up to a second.
const insertNotifyGap = 120 * time.Millisecond

// signedV1 is the v1 of a signature over body at the moment t, as given, with secret: "v1=" and the lower-case hex
// HMAC-SHA256 over "<t>.<body>" (M8 design 3.4), as a receiver computes it.
func signedV1(secret, t string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(t + "."))
	mac.Write(body)
	return "v1=" + hex.EncodeToString(mac.Sum(nil))
}

// sentEnvelope is what the delivery tests read of an envelope.
type sentEnvelope struct {
	ID      uuid.UUID  `json:"id"`
	Type    string     `json:"type"`
	ActorID *uuid.UUID `json:"actor_id"`
}

// byType are the requests a receiver was sent by their X-Nerve-Event, each type's in order.
func byType(r *receiver) map[string][]received {
	sent := map[string][]received{}
	for _, got := range r.requests() {
		sent[got.Header.Get("X-Nerve-Event")] = append(sent[got.Header.Get("X-Nerve-Event")], got)
	}
	return sent
}

// K2 (M8 design 3.1–3.4, M8 P2c spec §2.12): alice's five webhooks of acme, the test profile's most, each with its
// receiver on a 127.0.0.1 literal (R18): one takes every kind, four take them between them (the work items; the
// comments; the cycles and the modules; the projects). A write of each of the 23 external types in turn
// (externalWrites), each logged before the next is made, is delivered once to the one taking every kind and once to
// the one of the four taking its kind, never to the three that do not; every job completes. Each is an envelope its
// kind's contract shape takes, of its type, signed with each webhook's secret (the body or the t changed verifies
// not), the same event's id to both, a delivery id of each. issue.archived, nerve's own auto-archive, has actor_id
// null; the same run refused after the app's subscribers rolled back what it enqueued: none of it is delivered.
func TestWebhookDeliveryOfEachExternalTypeOnce(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	every := newReceiver(t, answers(http.StatusOK, ""))
	all := w.hookTo(t, "acme", `"project":true,"issue":true,"cycle":true,"module":true,"issue_comment":true`, every)
	hooks, receivers := map[webhookdomain.Kind]hookAnswer{}, map[webhookdomain.Kind]*receiver{}
	for _, kinds := range [][]webhookdomain.Kind{{webhookdomain.KindIssue}, {webhookdomain.KindIssueComment},
		{webhookdomain.KindCycle, webhookdomain.KindModule}, {webhookdomain.KindProject}} {
		members := make([]string, len(kinds))
		for i, k := range kinds {
			members[i] = fmt.Sprintf("%q:true", k)
		}
		r := newReceiver(t, answers(http.StatusOK, ""))
		h := w.hookTo(t, "acme", strings.Join(members, ","), r)
		for _, k := range kinds {
			hooks[k], receivers[k] = h, r
		}
	}

	logged := map[uuid.UUID]int{}
	var last time.Time
	for _, s := range externalWrites(t, w) {
		time.Sleep(time.Until(last.Add(insertNotifyGap)))
		last = time.Now()
		s.write()
		for _, h := range []hookAnswer{all, hooks[webhookdomain.KindOf(s.typ)]} {
			logged[h.ID]++
			awaitLogs(t, w.pool, h.ID, logged[h.ID])
		}
	}
	for _, h := range append(slices.Collect(maps.Values(hooks)), all) {
		awaitCompleted(t, w.pool, h.ID)
	}

	sent := byType(every)
	if types, want := slices.Sorted(maps.Keys(sent)), slices.Sorted(slices.Values(webhookdomain.ExternalTypes())); !slices.Equal(types, want) {
		t.Errorf("the webhook taking every kind was sent %q; want the 23, %q", types, want)
	}
	for typ, got := range sent {
		kind := webhookdomain.KindOf(typ)
		mine := byType(receivers[kind])[typ]
		if len(got) != 1 || len(mine) != 1 {
			t.Errorf("%s sent %d times to the webhook taking every kind, %d to the one taking %s; want once each", typ, len(got), len(mine), kind)
			continue
		}
		var e, twin sentEnvelope
		if json.Unmarshal(got[0].Body, &e) != nil || json.Unmarshal(mine[0].Body, &twin) != nil || e.Type != typ || twin.ID != e.ID {
			t.Errorf("%s: envelopes %s and %s; want its type, one event's id", typ, got[0].Body, mine[0].Body)
		}
		if a, b := got[0].Header.Get("X-Nerve-Delivery"), mine[0].Header.Get("X-Nerve-Delivery"); a == "" || b == "" || a == b {
			t.Errorf("%s: deliveries %q and %q; want one each", typ, a, b)
		}
		w.contract.CheckSchema(t, webhookEnvelopes[kind].envelope, got[0].Body)
		verifySignature(t, *all.Secret, got[0].Header.Get("X-Nerve-Signature"), got[0].Body)
		verifySignature(t, *hooks[kind].Secret, mine[0].Header.Get("X-Nerve-Signature"), mine[0].Body)
		if (typ == "issue.archived") != (e.ActorID == nil) || (typ == "issue.archived") != (twin.ActorID == nil) {
			t.Errorf("%s: actors %v and %v; want none for nerve's auto-archive alone", typ, e.ActorID, twin.ActorID)
		}
	}
	for _, kind := range slices.Sorted(maps.Keys(receivers)) {
		var want []string
		for _, typ := range webhookdomain.ExternalTypes() {
			if hooks[webhookdomain.KindOf(typ)].ID == hooks[kind].ID {
				want = append(want, typ)
			}
		}
		if got := slices.Sorted(maps.Keys(byType(receivers[kind]))); !slices.Equal(got, slices.Sorted(slices.Values(want))) {
			t.Errorf("the webhook taking %s was sent %q; want %q", kind, got, want)
		}
	}

	created := sent["issue.created"][0]
	stamp, v1, _ := strings.Cut(created.Header.Get("X-Nerve-Signature"), ",")
	at, err := strconv.ParseInt(strings.TrimPrefix(stamp, "t="), 10, 64)
	if err != nil {
		t.Fatalf("signature %q; want t=<unix seconds>,v1=<hex>", created.Header.Get("X-Nerve-Signature"))
	}
	if changed := bytes.Replace(created.Body, []byte(`"Ship"`), []byte(`"Shop"`), 1); bytes.Equal(changed, created.Body) ||
		signedV1(*all.Secret, strconv.FormatInt(at, 10), changed) == v1 {
		t.Errorf("a body changed from %s verifies; want it not to", created.Body)
	}
	if signedV1(*all.Secret, strconv.FormatInt(at+1, 10), created.Body) == v1 {
		t.Errorf("the body at t=%d verifies; want it only at t=%d", at+1, at)
	}
}
