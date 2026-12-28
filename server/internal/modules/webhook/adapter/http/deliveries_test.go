package httpadapter_test

import (
	"net/http"
	"reflect"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// A test delivery answers 202 and the id of the delivery it enqueued (M8 P2c spec §2.11), the webhook named by its
// id given to the use case.
func TestPingingAWebhook(t *testing.T) {
	f := &fakes{delivery: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000d1")}
	res, body := apitest.Do(t, newServer(t, f.useCases()), apitest.Request(http.MethodPost, pingPath, "alice", ""))
	if res.StatusCode != http.StatusAccepted || !sameJSON(t, body, `{"delivery_id":"0199a2b4-0000-7000-8000-0000000000d1"}`) {
		t.Errorf("POST %s = %d %s; want 202 and the delivery's id", pingPath, res.StatusCode, body)
	}
	if want := []call{{Caller: aliceID, Op: "pingWebhook", ID: hookID}}; !reflect.DeepEqual(f.calls, want) {
		t.Errorf("calls = %+v, want %+v", f.calls, want)
	}
}

// A page of a webhook's delivery log (M8 design 3.7, M8 P2c spec §2.11): each row as WebhookDelivery shows it, its
// delivery, event and attempt, the request's URL, its five headers, its body as sent and whether it was cut, the
// receiver's status and the start of its body or, with neither, the kind of error, how long it took and when; one
// given up with no headers and after how many tries; never
// its webhook or its owner. The next page's cursor, or null on the last. The limit and the cursor go to the use case
// as given, nil when left out.
func TestListingAWebhooksDeliveries(t *testing.T) {
	status, answered := 500, "<html>nope</html>"
	headers := map[string]string{"Content-Type": "application/json", "User-Agent": "Nerve-Webhook/1.2.3", "X-Nerve-Event": "issue.updated",
		"X-Nerve-Delivery": "0199a2b4-0000-7000-8000-0000000000d1", "X-Nerve-Signature": "t=1767225600,v1=" + strings.Repeat("ab", 32)}
	sent := app.DeliveryLog{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000e1"), WebhookID: hookID, OwnerID: aliceID,
		DeliveryID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000d1"), EventID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000f1"),
		EventType: "issue.updated", Attempt: 2, RequestURL: "https://example.com/hooks?x=1", RequestHeaders: headers, RequestBody: `{"id":"x"}`,
		RequestTruncated: true, ResponseStatus: &status, ResponseBody: &answered, DurationMS: 120, CreatedAt: created}
	timedOut := sent
	timedOut.ID, timedOut.Attempt, timedOut.RequestTruncated, timedOut.ResponseStatus, timedOut.ResponseBody, timedOut.ErrorKind, timedOut.CreatedAt =
		uuid.MustParse("0199a2b4-0000-7000-8000-0000000000e2"), 3, false, nil, nil, app.ErrorTimeout, changed
	givenUp := app.DeliveryLog{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000e3"), WebhookID: hookID, OwnerID: aliceID,
		DeliveryID: sent.DeliveryID, EventID: sent.EventID, EventType: "issue.updated", Attempt: 4, RequestURL: sent.RequestURL,
		ErrorKind: app.ErrorInternal, GivenUpAfter: 10, CreatedAt: changed}
	row := func(id, attempt, truncated, status, kind, body, at string) string {
		return `{"id":"0199a2b4-0000-7000-8000-0000000000` + id + `","delivery_id":"0199a2b4-0000-7000-8000-0000000000d1",` +
			`"event_id":"0199a2b4-0000-7000-8000-0000000000f1","event_type":"issue.updated","attempt":` + attempt + `,` +
			`"request_url":"https://example.com/hooks?x=1","request_headers":{"Content-Type":"application/json",` +
			`"User-Agent":"Nerve-Webhook/1.2.3","X-Nerve-Event":"issue.updated","X-Nerve-Delivery":"0199a2b4-0000-7000-8000-0000000000d1",` +
			`"X-Nerve-Signature":"t=1767225600,v1=` + strings.Repeat("ab", 32) + `"},"request_body":"{\"id\":\"x\"}",` +
			`"request_truncated":` + truncated + `,"response_status":` + status + `,"error_kind":` + kind + `,"given_up_after":null,"response_body":` + body + `,` +
			`"duration_ms":120,"created_at":"` + at + `"}`
	}
	page := `{"data":[{"id":"0199a2b4-0000-7000-8000-0000000000e3","delivery_id":"0199a2b4-0000-7000-8000-0000000000d1",` +
		`"event_id":"0199a2b4-0000-7000-8000-0000000000f1","event_type":"issue.updated","attempt":4,"request_url":"https://example.com/hooks?x=1",` +
		`"request_headers":null,"request_body":"","request_truncated":false,"response_status":null,"error_kind":"internal","given_up_after":10,` +
		`"response_body":null,"duration_ms":0,"created_at":"2026-11-20T11:00:00.123456Z"},` + row("e2", "3", "false", "null", `"timeout"`, "null", "2026-11-20T11:00:00.123456Z") + `,` +
		row("e1", "2", "true", "500", "null", `"<html>nope</html>"`, "2026-11-20T10:00:00.123456Z") + `],"next_cursor":"bmV4dA"}`
	for _, tt := range []struct {
		query, want string
		page        app.DeliveryPage
		limit       *int
		cursor      *string
	}{
		{"?limit=2&cursor=YWZ0ZXI", page, app.DeliveryPage{Logs: []app.DeliveryLog{givenUp, timedOut, sent}, NextCursor: "bmV4dA"}, intp(2), strp("YWZ0ZXI")},
		{"", `{"data":[],"next_cursor":null}`, app.DeliveryPage{}, nil, nil},
	} {
		t.Run("the query "+tt.query, func(t *testing.T) {
			f := &fakes{page: tt.page}
			res, body := apitest.Do(t, newServer(t, f.useCases()), apitest.Request(http.MethodGet, deliveriesPath+tt.query, "alice", ""))
			if res.StatusCode != http.StatusOK || !sameJSON(t, body, tt.want) {
				t.Errorf("GET %s%s = %d %s\nwant %s", deliveriesPath, tt.query, res.StatusCode, body, tt.want)
			}
			if want := []call{{Caller: aliceID, Op: "listWebhookDeliveries", ID: hookID, Limit: tt.limit, Cursor: tt.cursor}}; !reflect.DeepEqual(f.calls, want) {
				t.Errorf("calls = %+v, want %+v", f.calls, want)
			}
		})
	}
}

func intp(n int) *int       { return &n }
func strp(s string) *string { return &s }
