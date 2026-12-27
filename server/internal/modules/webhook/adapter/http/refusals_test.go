package httpadapter_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// refusal is a use case's error and the answer it is.
type refusal struct {
	err    error
	status int
	want   string
}

// answers reports whether res, with body, is the refusal r: its status, its
// problem and, when nerve is busy, the second after which to try again.
func (r refusal) answers(res *http.Response, body string) bool {
	retryAfter := ""
	if r.status == http.StatusServiceUnavailable {
		retryAfter = "1"
	}
	return res.StatusCode == r.status && body == r.want+"\n" && res.Header.Get("Retry-After") == retryAfter
}

// refusals are every refusal the module's operations declare, by name, and
// a failure: the URL's own, a 422 without a field for an address refused
// or unresolved (M8 P2b spec R3), which never says why; a page's size out
// of range and a cursor not the list's (M8 P2c spec §2.11).
func refusals(t *testing.T) map[string]refusal {
	t.Helper()
	_, blank := domain.NormalizeURL(" ", nil)
	_, long := domain.NormalizeURL("http://127.0.0.1/"+strings.Repeat("a", 1024), func(string) (string, error) { return "", nil })
	_, size := shared.PageSize(new(int))
	if blank == nil || long == nil || size == nil {
		t.Fatalf("a blank or a long URL, or a page of none, was not refused: blank = %v; long = %v; size = %v", blank, long, size)
	}
	return map[string]refusal{
		"blank": {blank, http.StatusUnprocessableEntity, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity",` +
			`"detail":"The request has invalid values.","errors":[{"field":"url","code":"required","message":"is required"}]}`},
		"too long": {long, http.StatusUnprocessableEntity, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity",` +
			`"detail":"The request has invalid values.","errors":[{"field":"url","code":"too_long","message":"must be at most 1024 bytes"}]}`},
		"no workspace": {domain.ErrWorkspaceNotFound, http.StatusNotFound,
			`{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`},
		"no webhook": {domain.ErrNotFound, http.StatusNotFound,
			`{"status":404,"code":"webhook.not_found","title":"Not Found","detail":"The webhook does not exist, or you cannot see it."}`},
		"forbidden": {shared.Forbidden(), http.StatusForbidden, `{"status":403,"code":"forbidden","title":"Forbidden","detail":"Your role does not allow this."}`},
		"not allowed": {domain.ErrURLNotAllowed, http.StatusUnprocessableEntity,
			`{"status":422,"code":"webhook.url_not_allowed","title":"Unprocessable Entity","detail":"This URL cannot be used for a webhook."}`},
		"unresolvable": {domain.ErrURLUnresolvable, http.StatusUnprocessableEntity,
			`{"status":422,"code":"webhook.url_unresolvable","title":"Unprocessable Entity","detail":"The URL's host name could not be resolved."}`},
		"taken": {domain.ErrURLTaken, http.StatusConflict,
			`{"status":409,"code":"webhook.url_taken","title":"Conflict","detail":"Another webhook of this workspace has this URL."}`},
		"busy": {shared.ServerBusy(time.Second), http.StatusServiceUnavailable,
			`{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`},
		"failure": {errGone, http.StatusInternalServerError, `{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
		"limit reached": {domain.ErrLimitReached, http.StatusConflict,
			`{"status":409,"code":"webhook.limit_reached","title":"Conflict","detail":"This workspace has as many webhooks as it may have."}`},
		"deliveries off": {domain.ErrDeliveryDisabled, http.StatusConflict,
			`{"status":409,"code":"webhook.delivery_disabled","title":"Conflict","detail":"Webhook deliveries are turned off on this instance."}`},
		"page size": {size, http.StatusUnprocessableEntity, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity",` +
			`"detail":"The request has invalid values.","errors":[{"field":"limit","code":"out_of_range","message":"must be between 1 and 100"}]}`},
		"cursor": {shared.InvalidCursor(), http.StatusBadRequest, `{"status":400,"code":"bad_request","title":"Bad Request",` +
			`"detail":"The cursor is not one this list can read.","errors":[{"field":"cursor","code":"invalid_format","message":"is not a cursor this list can read"}]}`},
	}
}

// Each operation answers each refusal its x-problem-codes declare, and a
// failure, as the use case gives it: the problem, its status and its code.
func TestTheRefusalsOfEachOperation(t *testing.T) {
	all := refusals(t)
	url := []string{"blank", "too long", "not allowed", "unresolvable", "taken"}
	for _, op := range []struct {
		method, path, body string
		refusals           []string
	}{
		{http.MethodGet, listPath, "", []string{"no workspace", "forbidden", "failure"}},
		{http.MethodPost, listPath, `{"url":" "}`, append([]string{"no workspace", "forbidden", "busy", "failure", "limit reached"}, url...)},
		{http.MethodGet, hookPath, "", []string{"no webhook", "forbidden", "failure"}},
		{http.MethodPatch, hookPath, `{"url":" "}`, append([]string{"no webhook", "forbidden", "busy", "failure"}, url...)},
		{http.MethodDelete, hookPath, "", []string{"no webhook", "forbidden", "busy", "failure"}},
		{http.MethodPost, secretPath, "", []string{"no webhook", "forbidden", "busy", "failure"}},
		{http.MethodPost, pingPath, "", []string{"no webhook", "forbidden", "busy", "failure", "deliveries off"}},
		{http.MethodGet, deliveriesPath, "", []string{"no webhook", "forbidden", "failure", "page size", "cursor"}},
	} {
		for _, name := range op.refusals {
			tt := all[name]
			f := &fakes{err: tt.err}
			res, body := apitest.Do(t, newServer(t, f.useCases()), apitest.Request(op.method, op.path, "alice", op.body))
			if !tt.answers(res, body) {
				t.Errorf("%s %s, %s: %d %s, Retry-After %q; want %d %s", op.method, op.path, name, res.StatusCode, body, res.Header.Get("Retry-After"), tt.status, tt.want)
			}
			if len(f.calls) != 1 {
				t.Errorf("%s %s, %s: the use cases got %+v, want one call", op.method, op.path, name, f.calls)
			}
		}
	}
}

// problemCode is the code of the problem body.
func problemCode(t *testing.T, body string) string {
	t.Helper()
	var p struct{ Code string }
	if err := json.Unmarshal([]byte(body), &p); err != nil {
		t.Fatalf("not a problem: %s", body)
	}
	return p.Code
}

// A body that is not the creation's or the change's structure answers 400
// bad_request before any use case: not an object, null for any field, a
// value of another type, a field of the webhook the body does not write
// (its secret, its owner, its state), and a creation without a URL. The
// URL's value is the use case's.
func TestABodyHeldToItsStructure(t *testing.T) {
	broken := []string{`[]`, `"http://example.com/"`, `{"url":null}`, `{"url":1}`, `{"url":["http://example.com/"]}`, `{"project":null}`,
		`{"issue":"true"}`, `{"cycle":1}`, `{"module":null}`, `{"issue_comment":0}`, `{"is_active":null}`, `{"is_active":"false"}`,
		`{"secret":"nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"}`, `{"owner_id":"0199a2b4-0000-7000-8000-000000000001"}`,
		`{"disabled_reason":null}`, `{"consecutive_failures":0}`, `{"secret_available":true}`, `{"workspace_id":"0199a2b4-0000-7000-8000-00000000000a"}`,
		`{"events":["issue"]}`, `{"URL":"http://example.com/"}`}
	f := &fakes{}
	h := newServer(t, f.useCases())
	for _, body := range append(broken, `{}`, `{"project":true}`) {
		t.Run(body, func(t *testing.T) {
			if res, got := apitest.Do(t, h, apitest.Request(http.MethodPost, listPath, "alice", body)); res.StatusCode != http.StatusBadRequest || problemCode(t, got) != "bad_request" {
				t.Errorf("POST %s %s = %d %s, want 400 bad_request", listPath, body, res.StatusCode, got)
			}
		})
	}
	for _, body := range broken {
		t.Run("PATCH "+body, func(t *testing.T) {
			if res, got := apitest.Do(t, h, apitest.Request(http.MethodPatch, hookPath, "alice", body)); res.StatusCode != http.StatusBadRequest || problemCode(t, got) != "bad_request" {
				t.Errorf("PATCH %s = %d %s, want 400 bad_request", body, res.StatusCode, got)
			}
		})
	}
	if len(f.calls) != 0 {
		t.Errorf("the use cases got %+v, want none", f.calls)
	}
}
