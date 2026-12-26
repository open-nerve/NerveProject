package bootstrap

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"
)

// listedDelivery is a row of a webhook's log as listWebhookDeliveries answers it, what the tests of its owner read.
type listedDelivery struct {
	DeliveryID  uuid.UUID `json:"delivery_id"`
	EventType   string    `json:"event_type"`
	RequestBody string    `json:"request_body"`
}

// listedFor are the rows of the webhook hook's log the account name lists, as the API pages them, one page (M8
// design 3.7): the rows whose owner he is.
func (w issueWorld) listedFor(t *testing.T, name string, hook uuid.UUID) []listedDelivery {
	t.Helper()
	var page struct {
		Data       []listedDelivery `json:"data"`
		NextCursor *string          `json:"next_cursor"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodGet, hookPath(hook)+"/deliveries", "", http.StatusOK), &page)
	if page.NextCursor != nil {
		t.Fatalf("%s's log of %s pages on; want one page", name, hook)
	}
	return page.Data
}

// typesOf are the event types of rows, in their order.
func typesOf(rows []listedDelivery) []string {
	out := make([]string, len(rows))
	for n, r := range rows {
		out[n] = r.EventType
	}
	return out
}

// The log is the owner's for whom each request was rendered, and a takeover starts it anew (S2; M8 design 3.6, 3.7, M8
// P2c spec §2.13, R7, re-106 I1). alice is a member of Plans, her private project; wanda, acme's other admin, is none
// of its members.
//   - alice's webhook of acme takes the work items and the projects. Plans' work item made is delivered to her
//     receiver, and logged: alice lists the row, Plans' work item in its body; wanda lists none.
//   - wanda changes its URL and takes it over. Plans' work item changed is delivered no more, nor logged: wanda reads
//     no work item of Plans. Plans renamed is delivered to her receiver: a workspace's admin reads each of its
//     projects (R7). She lists that row alone; alice lists hers alone.
//   - In flight: alice's second webhook taking the work items has its receiver, sent Plans' work item changed, wait
//     for wanda to change that webhook's URL before it answers 200. The webhook is wanda's, the row alice's, for
//     whom it was rendered: alice lists it, wanda none.
func TestWebhookLogsAreTheRenderingOwnersAndATakeoverStartsAnew(t *testing.T) {
	t.Parallel()
	w := oneWorkerWorld(t)
	plans := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Plans","identifier":"PLN","network":0}`)
	hers, wandas := newReceiver(t, answers(http.StatusOK, "")), newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"project":true,"issue":true`, hers)
	item := w.newWorkItemIn(t, plans, `{"name":"Secret plan"}`)
	hers.await(t, 1)
	awaitCompleted(t, w.pool, hook.ID)
	if listed := w.listedFor(t, "alice", hook.ID); len(listed) != 1 || listed[0].EventType != "issue.created" ||
		!strings.Contains(listed[0].RequestBody, "Secret plan") {
		t.Fatalf("alice lists %+v; want her row of Plans' work item made, its body with it", listed)
	}
	if listed := w.listedFor(t, "wanda", hook.ID); len(listed) != 0 {
		t.Fatalf("wanda lists %+v of alice's rows; want none", listed)
	}

	taken := hookOf(t, w.send(t, "wanda", http.MethodPatch, hookPath(hook.ID), hookBody(wandas.url("/wanda")), http.StatusOK))
	if taken.OwnerID != w.ids["wanda"] {
		t.Fatalf("wanda's change of the URL answered %s its owner; want wanda", taken.OwnerID)
	}
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Secret plan 2"}`, http.StatusOK)
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+plans.String(), `{"name":"Plans 2"}`, http.StatusOK)
	wandas.await(t, 1)
	awaitCompleted(t, w.pool, hook.ID)
	if events := eventsOf(t, wandas); len(events) != 1 || events[0].Type != "project.updated" || dataOf(t, events[0])["id"] != plans.String() {
		t.Errorf("wanda's receiver was sent %+v; want Plans renamed alone", events)
	}
	if n := len(hers.requests()); n != 1 {
		t.Errorf("alice's receiver was sent %d requests; want the one before the takeover", n)
	}
	if got := typesOf(w.listedFor(t, "wanda", hook.ID)); !slices.Equal(got, []string{"project.updated"}) {
		t.Errorf("wanda lists %q; want her row of Plans renamed alone", got)
	}
	if got := typesOf(w.listedFor(t, "alice", hook.ID)); !slices.Equal(got, []string{"issue.created"}) {
		t.Errorf("alice lists %q; want her row from before the takeover alone", got)
	}

	var second hookAnswer
	inFlight := newReceiver(t, func(received, int) (int, []byte) {
		if status, answer := call(t, w.contract, http.MethodPatch, w.base+hookPath(second.ID), w.tokens["wanda"],
			hookBody("http://127.0.0.1:9/wanda")); status != http.StatusOK {
			t.Errorf("wanda's takeover in flight = %d %s; want 200", status, answer)
		}
		return http.StatusOK, nil
	})
	second = w.hookTo(t, "acme", `"issue":true`, inFlight)
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Secret plan 3"}`, http.StatusOK)
	inFlight.await(t, 1)
	awaitCompleted(t, w.pool, second.ID)
	logs := awaitLogs(t, w.pool, second.ID, 1)
	if row := storedHook(t, w.pool, second.ID); len(logs) != 1 || logs[0].OwnerID != w.ids["alice"] || row.OwnerID != w.ids["wanda"] {
		t.Errorf("the takeover in flight: logged %+v, the webhook's owner %s; want the row alice's, the webhook wanda's", logs, row.OwnerID)
	}
	if listed := w.listedFor(t, "alice", second.ID); len(listed) != 1 || listed[0].DeliveryID != logs[0].DeliveryID ||
		!strings.Contains(listed[0].RequestBody, "Secret plan 3") {
		t.Errorf("alice lists %+v; want the row rendered for her, Plans' work item in its body", listed)
	}
	if listed := w.listedFor(t, "wanda", second.ID); len(listed) != 0 {
		t.Errorf("wanda lists %+v; want none: the row in flight when she took the webhook over is alice's", listed)
	}
	for _, r := range []*receiver{hers, wandas, inFlight} {
		payloadsLeakFree(t, r)
	}
	for _, got := range wandas.requests() {
		if strings.Contains(string(got.Body), "Secret plan") {
			t.Errorf("wanda's receiver holds Plans' work item: %s", got.Body)
		}
	}
}
