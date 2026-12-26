package bootstrap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"testing"
	"uuid"

	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// The marks of a signed URL, S3's and the local driver's ("<path>?payload=…&tag=…", asset/adapter/local/token.go,
// its & written & in JSON), and an e-mail address: no payload holds either (M8 design 3.2, M8 P2c spec §2.13,
// M5-M8-04).
var (
	signedURL    = regexp.MustCompile(`(?i)x-amz-|[?&]payload=|(&|\\u0026)tag=`)
	emailAddress = regexp.MustCompile(`[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+`)
)

// leakFree checks body, a payload or its data, named what, for a signed URL's mark and an e-mail address.
func leakFree(t *testing.T, what string, body []byte) {
	t.Helper()
	if mark := signedURL.Find(body); mark != nil {
		t.Errorf("%s holds a signed URL's mark %q: %s", what, mark, body)
	}
	if address := emailAddress.Find(body); address != nil {
		t.Errorf("%s holds the e-mail address %s: %s", what, address, body)
	}
}

// leftOut checks data, a delivery's data rendered as shape, for the fields its read shape has and it leaves out, the
// reader's and the signed (webhookShapes; M8 design 3.2): none is there.
func leftOut(t *testing.T, what string, data []byte, shape string) {
	t.Helper()
	var fields map[string]json.RawMessage
	if json.Unmarshal(data, &fields) != nil {
		return
	}
	for _, s := range webhookShapes {
		for _, field := range s.less {
			if _, ok := fields[field]; ok && s.shape == shape {
				t.Errorf("%s's data, a %s, has %s, which it leaves out: %s", what, shape, field, data)
			}
		}
	}
}

// payloadsLeakFree checks every request r was sent, whatever T13's test sent it: no signed URL's mark, no e-mail
// address (leakFree), and its data without the fields its kind's rendered shape leaves out (leftOut).
func payloadsLeakFree(t *testing.T, r *receiver) {
	t.Helper()
	for n, got := range r.requests() {
		var e struct {
			Type string          `json:"type"`
			Data json.RawMessage `json:"data"`
		}
		if err := json.Unmarshal(got.Body, &e); err != nil {
			t.Errorf("request %d is not an envelope: %v: %s", n, err, got.Body)
			continue
		}
		what := fmt.Sprintf("request %d (%s)", n, e.Type)
		leakFree(t, what, got.Body)
		leftOut(t, what, e.Data, webhookEnvelopes[webhookdomain.KindOf(e.Type)].rendered)
	}
}

// sentEvent is a request a receiver was sent as the tests of T13 read it: its envelope's type, data and changes.
type sentEvent struct {
	Type    string                 `json:"type"`
	Data    json.RawMessage        `json:"data"`
	Changes []webhookdomain.Change `json:"changes"`
}

// eventsOf are the requests r was sent, in order, each read (sentEvent).
func eventsOf(t *testing.T, r *receiver) []sentEvent {
	t.Helper()
	got := r.requests()
	out := make([]sentEvent, len(got))
	for n, g := range got {
		if err := json.Unmarshal(g.Body, &out[n]); err != nil {
			t.Fatalf("request %d is not an envelope: %v: %s", n, err, g.Body)
		}
	}
	return out
}

// dataOf is e's data as a map of its fields.
func dataOf(t *testing.T, e sentEvent) map[string]any {
	t.Helper()
	var data map[string]any
	if err := json.Unmarshal(e.Data, &data); err != nil {
		t.Fatalf("%s's data %s: %v", e.Type, e.Data, err)
	}
	return data
}

// No payload holds a signed URL, an e-mail address or a field M8 design 3.2 leaves out (M8 P2c spec §2.13, M5-M8-04),
// nor does its row of webhook_logs. alice's webhook of acme taking the work items, their comments and the projects is
// sent, one at a time, alice's work item of Web made, its description given an image, an attachment, bob's comment on
// it, and Web given a cover. The read API answers Web with its cover's signed URL, and acme's members with their
// addresses, which the two checks find; the delivery gives the cover's asset id alone, and neither member_role nor
// sort_order; the work item neither is_subscribed nor sub_issues_count, its image by its asset id in its description,
// its attachment counted.
func TestWebhookPayloadsHoldNoSignedURLNoAddressNoReadersField(t *testing.T) {
	t.Parallel()
	w := oneWorkerWorld(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"project":true,"issue":true,"issue_comment":true`, r)
	var item uuid.UUID
	var image, cover preparedAssetAnswer
	alice := func(method, path, body string) { w.send(t, "alice", method, path, body, http.StatusOK) }
	steps := []func(){
		func() { item = w.newWorkItem(t) },
		func() {
			image = uploadedAssetHTTP(t, w, "alice", "ISSUE_DESCRIPTION", assetScopeBody("issue", item), "body.png", "image/png", assetTestPNG(t))
			alice(http.MethodPatch, "/api/v0/issues/"+item.String(), fmt.Sprintf(`{"description_html":%q}`, issueImageHTML(image.Asset.ID)))
		},
		func() {
			uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", assetScopeBody("issue", item), "plan.txt", "text/plain", []byte("abc"))
		},
		func() { w.newComment(t, "bob", item) },
		func() {
			cover = uploadedAssetHTTP(t, w, "alice", "PROJECT_COVER", assetScopeBody("project", w.web), "cover.png", "image/png", assetTestPNG(t))
			alice(http.MethodPatch, "/api/v0/projects/"+w.web.String(), fmt.Sprintf(`{"cover_image_asset_id":%q}`, cover.Asset.ID))
		},
	}
	for n, step := range steps {
		step()
		r.await(t, n+1)
	}
	awaitCompleted(t, w.pool, hook.ID)

	var read struct {
		CoverImageURL *string `json:"cover_image_url"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodGet, "/api/v0/projects/"+w.web.String(), "", http.StatusOK), &read)
	if read.CoverImageURL == nil || !signedURL.MatchString(*read.CoverImageURL) {
		t.Fatalf("the read API answers Web's cover %v; want its signed URL, which the check here would find", read.CoverImageURL)
	}
	addresses := emailAddress.FindAllString(w.send(t, "alice", http.MethodGet, "/api/v0/workspaces/acme/members", "", http.StatusOK), -1)
	for _, name := range []string{"alice", "bob"} {
		if !slices.Contains(addresses, name+"@example.com") {
			t.Fatalf("the check finds the addresses %q in the read API's members of acme; want %s's", addresses, name)
		}
	}
	events := eventsOf(t, r)
	if types := []string{"issue.created", "issue.updated", "issue.updated", "issue_comment.created", "project.updated"}; len(events) != len(types) ||
		!slices.EqualFunc(events, types, func(e sentEvent, typ string) bool { return e.Type == typ }) {
		t.Fatalf("sent %d requests %+v; want %q", len(events), events, types)
	}
	described, attached, project := dataOf(t, events[1]), dataOf(t, events[2]), dataOf(t, events[4])
	if html, _ := described["description_html"].(string); !strings.Contains(html, image.Asset.ID.String()) {
		t.Errorf("the work item's description %q; want its image by its asset id", html)
	}
	if attached["attachment_count"] != float64(1) {
		t.Errorf("the work item's attachments %v; want the one", attached["attachment_count"])
	}
	if project["cover_image_asset_id"] != cover.Asset.ID.String() {
		t.Errorf("Web's cover %v; want its asset id %s", project["cover_image_asset_id"], cover.Asset.ID)
	}
	payloadsLeakFree(t, r)
	for n, l := range awaitLogs(t, w.pool, hook.ID, len(events)) {
		leakFree(t, fmt.Sprintf("the log's row %d (%s)", n, l.EventType), []byte(l.Body))
	}
}
