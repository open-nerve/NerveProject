package bootstrap

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// listedCall is an ApiCall of GET /me/api-calls, as the test compares it.
type listedCall struct {
	ID             string    `json:"id"`
	Method         string    `json:"method"`
	Route          string    `json:"route"`
	CredentialKind string    `json:"credential_kind"`
	APITokenID     *string   `json:"api_token_id"`
	RequestID      string    `json:"request_id"`
	CreatedAt      time.Time `json:"created_at"`
}

// listedBefore reports whether a comes before b in a page: newer, or as new
// with the greater id (the ids' text sorts as their bytes do).
func listedBefore(a, b listedCall) bool {
	return a.CreatedAt.After(b.CreatedAt) || a.CreatedAt.Equal(b.CreatedAt) && a.ID > b.ID
}

// GET /me/api-calls answers the caller's own calls alone (M8 design 3.10;
// M8 P3a spec §2.9, R7, R12): ann writes with her session and with a
// personal access token, bob with his session and with his, in turns. Ann's
// pages of two are her rows, newest first and then by id, each once, until
// next_cursor is null; bob's never come. Filtered by her token's id, its
// rows alone; by bob's token's id, an empty page though his token has a row
// (whole-branch review, minor 3), as for any token not hers. A cursor that
// is none answers 400, limit=0 422 validation_failed, an api_token_id that
// is no uuid 400. Every answer is checked against the contract.
func TestListApiCallsReadsOnlyTheCallersOwn(t *testing.T) {
	t.Parallel()
	dbURL := pgtest.NewDatabase(t)
	base, pool := startApp(t, testConfig(t, dbURL, false), migrations.FS()), openPool(t, dbURL)
	contract := apitest.Load(t)
	ann := registerAccount(t, contract, base, "ann@example.com").AccessToken
	bob := registerAccount(t, contract, base, "bob@example.com").AccessToken
	annPAT, bobPAT := createPAT(t, contract, base, ann), createPAT(t, contract, base, bob)
	for i, w := range []struct{ id, token string }{
		{"list-ann-1", ann}, {"list-ann-pat-1", annPAT.Token}, {"list-bob-1", bob}, {"list-bob-pat-1", bobPAT.Token},
		{"list-ann-2", ann}, {"list-ann-pat-2", annPAT.Token}, {"list-bob-2", bob},
	} {
		req := tracedRequest(t, w.id, "k10-test/1.0", http.MethodPatch, base+"/api/v0/me", w.token, fmt.Sprintf(`{"first_name":"N%d"}`, i))
		if res, out := send(t, req); res.StatusCode != http.StatusOK {
			t.Fatalf("%s: PATCH /me = %d %s", w.id, res.StatusCode, out)
		}
	}
	awaitCall(t, pool, "list-bob-2")
	own := callRows(t, pool, userIDOf(t, pool, "ann@example.com"))
	if len(own) != 5 {
		t.Fatalf("ann has %d rows, want 5: her token's creation and four writes", len(own))
	}

	list := func(query string) (int, []byte) {
		t.Helper()
		req := newRequest(t, http.MethodGet, base+"/api/v0/me/api-calls"+query, ann, nil)
		res, body := send(t, req)
		contract.CheckResponse(t, req, res)
		return res.StatusCode, body
	}
	page := func(query string) (calls []listedCall, next *string) {
		t.Helper()
		status, body := list(query)
		var p struct {
			Data       []listedCall `json:"data"`
			NextCursor *string      `json:"next_cursor"`
		}
		if status != http.StatusOK {
			t.Fatalf("GET /me/api-calls%s = %d %s", query, status, body)
		}
		decodeAnswer(t, string(body), &p)
		return p.Data, p.NextCursor
	}

	var listed []listedCall
	query := "?limit=2"
	for pages := 1; ; pages++ {
		calls, next := page(query)
		if len(calls) > 2 || pages > len(own) {
			t.Fatalf("page %d of two has %d calls", pages, len(calls))
		}
		listed = append(listed, calls...)
		if next == nil {
			break
		}
		query = "?limit=2&cursor=" + url.QueryEscape(*next)
	}
	if len(listed) != len(own) {
		t.Errorf("ann's pages list %d calls, want her %d: %+v", len(listed), len(own), listed)
	}
	for i := range min(len(listed), len(own)) {
		got, want := listed[i], own[i]
		if got.ID != want.ID.String() || got.RequestID != want.RequestID || got.Method != want.Method || got.Route != want.Route ||
			got.CredentialKind != want.Kind || !got.CreatedAt.Equal(want.CreatedAt) {
			t.Errorf("call %d listed %+v; want ann's %+v, newest first and then by id", i, got, want)
		}
		if i > 0 && !listedBefore(listed[i-1], got) {
			t.Errorf("call %d %+v is listed after %+v; want created_at, then id, descending", i, got, listed[i-1])
		}
	}

	byToken, next := page("?api_token_id=" + annPAT.ID)
	if len(byToken) != 2 || next != nil || byToken[0].RequestID != "list-ann-pat-2" || byToken[1].RequestID != "list-ann-pat-1" {
		t.Errorf("ann's calls by her token: %+v, next %v; want list-ann-pat-2 and list-ann-pat-1 alone", byToken, next)
	}
	for _, c := range byToken {
		if c.APITokenID == nil || *c.APITokenID != annPAT.ID || c.CredentialKind != "pat" {
			t.Errorf("a call by her token %+v; want token %s, pat", c, annPAT.ID)
		}
	}
	if rows := queryCalls(t, pool, "api_token_id = $1", uuid.MustParse(bobPAT.ID)); len(rows) != 1 || rows[0].RequestID != "list-bob-pat-1" {
		t.Errorf("bob's token has %d rows: %+v; want list-bob-pat-1's", len(rows), rows)
	}
	if others, next := page("?api_token_id=" + bobPAT.ID); len(others) != 0 || next != nil {
		t.Errorf("ann's calls by bob's token: %+v, next %v; want an empty page", others, next)
	}
	for _, tt := range []struct {
		query  string
		status int
		code   string
	}{
		{"?cursor=not-a-cursor", http.StatusBadRequest, "bad_request"},
		{"?limit=0", http.StatusUnprocessableEntity, "validation_failed"},
		{"?api_token_id=x", http.StatusUnprocessableEntity, "validation_failed"},
	} {
		if status, body := list(tt.query); status != tt.status || problemCode(t, body) != tt.code {
			t.Errorf("GET /me/api-calls%s = %d %s; want %d %s", tt.query, status, body, tt.status, tt.code)
		}
	}
}
