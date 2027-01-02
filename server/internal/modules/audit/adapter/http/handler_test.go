package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Every problem code the module's operation declares must be answered by a
// test here (M2 design 3.11): listApiCalls's validation_failed.
func TestMain(m *testing.M) { apitest.Main(m, "audit") }

var (
	aliceID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	tokenID = uuid.MustParse("0199a2b4-0000-7000-8000-0000000000a1")
	logged  = time.Date(2026, 12, 8, 10, 0, 0, 123456000, time.UTC)
)

// accounts are the callers, each by his name as the token.
var accounts = sharedtest.Accounts{"alice": aliceID}

// callsPath is listApiCalls's path.
const callsPath = "/api/v0/me/api-calls"

// newServer serves the module's API over uc, as bootstrap mounts it.
func newServer(t *testing.T, uc httpadapter.ListCallsUseCase) http.Handler {
	t.Helper()
	return serverWithHistory(t, uc, nil)
}
func serverWithHistory(t *testing.T, uc httpadapter.ListCallsUseCase, history httpadapter.HistoryUseCase) http.Handler {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger: logger, Authenticator: accounts, MaxBodyBytes: 4096, RequestTimeout: 5 * time.Second, IPv6PrefixLen: 64,
		Anonymous: limit, Authenticated: limit, AuthFailure: limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, uc, history)
	return router
}

// list asks for alice's calls with query and checks the answer against the
// contract.
func list(t *testing.T, h http.Handler, query string) (*http.Response, string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, callsPath+query, nil)
	req.Header.Set("Authorization", "Bearer alice")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	res := rec.Result()
	apitest.Load(t).CheckResponse(t, req, res)
	body, _ := io.ReadAll(res.Body)
	return res, string(body)
}

// sameJSON tells whether got and want are the same JSON value: each key
// there or not alike, null apart from a key left out.
func sameJSON(t *testing.T, got, want string) bool {
	t.Helper()
	var g, w any
	if err := json.Unmarshal([]byte(want), &w); err != nil {
		t.Fatalf("the wanted %s: %v", want, err)
	}
	return json.Unmarshal([]byte(got), &g) == nil && reflect.DeepEqual(g, w)
}

// asked is what the use case was asked: by whom, and the filter, limit and
// cursor as given.
type asked struct {
	Caller  uuid.UUID
	TokenID *uuid.UUID
	Limit   *int
	Cursor  *string
}

// fakeList is app.ListCalls: it records what it is asked and answers page,
// or err.
type fakeList struct {
	asked []asked
	page  app.CallPage
	err   error
}

func (f *fakeList) Execute(ctx context.Context, tokenID *uuid.UUID, limit *int, cursor *string) (app.CallPage, error) {
	a := asked{TokenID: tokenID, Limit: limit, Cursor: cursor}
	if actor, err := shared.RequireActor(ctx); err == nil {
		a.Caller = actor.UserID
	}
	f.asked = append(f.asked, a)
	return f.page, f.err
}

// A page of the caller's calls (M8 P3a spec §2.7): each row as ApiCall shows
// it, a token's with its id and the client's address, a session's with
// both null when the address was not known; the next page's cursor, or null
// on the last. The filter, the limit and the cursor go to the use case as
// given, nil when left out.
func TestListingTheCallersAPICalls(t *testing.T) {
	byToken := domain.Call{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000c1"), ActorID: aliceID, Kind: domain.PAT, APITokenID: tokenID,
		Method: "PATCH", Route: "/api/v0/issues/{issue_id}", Path: "/api/v0/issues/0199a2b4-0000-7000-8000-0000000000e1", Status: 200,
		DurationMS: 12, IP: netip.MustParseAddr("2001:db8::7"), UserAgent: "nerve-cli/1.0", RequestID: "req-1", CreatedAt: logged.Add(time.Second)}
	bySession := domain.Call{ID: uuid.MustParse("0199a2b4-0000-7000-8000-0000000000c2"), ActorID: aliceID, Kind: domain.Session,
		Method: "POST", Route: "/api/v0/me/recent-visits", Path: "/api/v0/me/recent-visits", Status: 499, DurationMS: 0,
		UserAgent: "", RequestID: "0199a2b4-0000-7000-8000-0000000000f1", CreatedAt: logged}
	page := `{"data":[` +
		`{"id":"0199a2b4-0000-7000-8000-0000000000c1","method":"PATCH","route":"/api/v0/issues/{issue_id}",` +
		`"path":"/api/v0/issues/0199a2b4-0000-7000-8000-0000000000e1","status":200,"duration_ms":12,"credential_kind":"pat",` +
		`"api_token_id":"0199a2b4-0000-7000-8000-0000000000a1","ip":"2001:db8::7","user_agent":"nerve-cli/1.0","request_id":"req-1",` +
		`"created_at":"2026-12-08T10:00:01.123456Z"},` +
		`{"id":"0199a2b4-0000-7000-8000-0000000000c2","method":"POST","route":"/api/v0/me/recent-visits",` +
		`"path":"/api/v0/me/recent-visits","status":499,"duration_ms":0,"credential_kind":"session",` +
		`"api_token_id":null,"ip":null,"user_agent":"","request_id":"0199a2b4-0000-7000-8000-0000000000f1",` +
		`"created_at":"2026-12-08T10:00:00.123456Z"}],"next_cursor":"bmV4dA"}`
	intp := func(n int) *int { return &n }
	strp := func(s string) *string { return &s }
	for _, tt := range []struct {
		name, query, want string
		page              app.CallPage
		asked             asked
	}{
		{"filtered, a page and a cursor", "?limit=2&cursor=YWZ0ZXI&api_token_id=0199a2b4-0000-7000-8000-0000000000a1", page,
			app.CallPage{Calls: []domain.Call{byToken, bySession}, NextCursor: "bmV4dA"}, asked{aliceID, &tokenID, intp(2), strp("YWZ0ZXI")}},
		{"the token alone", "?api_token_id=0199a2b4-0000-7000-8000-0000000000a1", `{"data":[],"next_cursor":null}`,
			app.CallPage{Calls: []domain.Call{}}, asked{Caller: aliceID, TokenID: &tokenID}},
		{"nothing given", "", `{"data":[],"next_cursor":null}`, app.CallPage{}, asked{Caller: aliceID}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := &fakeList{page: tt.page}
			res, body := list(t, newServer(t, f), tt.query)
			if res.StatusCode != http.StatusOK || !sameJSON(t, body, tt.want) {
				t.Errorf("GET %s%s = %d %s\nwant %s", callsPath, tt.query, res.StatusCode, body, tt.want)
			}
			if want := []asked{tt.asked}; !reflect.DeepEqual(f.asked, want) {
				t.Errorf("asked %+v, want %+v", f.asked, want)
			}
		})
	}
}

// The use case's refusals are the operation's: a page's size out of range
// is 422 validation_failed on limit, the one code listApiCalls declares; a
// cursor not the list's 400 bad_request on cursor; a failure 500.
func TestTheRefusalsOfListingAPICalls(t *testing.T) {
	_, size := shared.PageSize(new(int))
	if size == nil {
		t.Fatal("a page of none was not refused")
	}
	for _, tt := range []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"page size", size, http.StatusUnprocessableEntity, `{"status":422,"code":"validation_failed","title":"Unprocessable Entity",` +
			`"detail":"The request has invalid values.","errors":[{"field":"limit","code":"out_of_range","message":"must be between 1 and 100"}]}`},
		{"cursor", shared.InvalidCursor(), http.StatusBadRequest, `{"status":400,"code":"bad_request","title":"Bad Request",` +
			`"detail":"The cursor is not one this list can read.","errors":[{"field":"cursor","code":"invalid_format","message":"is not a cursor this list can read"}]}`},
		{"failure", errors.New("connection reset"), http.StatusInternalServerError, `{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := &fakeList{err: tt.err}
			res, body := list(t, newServer(t, f), "?limit=0")
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("GET %s?limit=0, %s: %d %s, want %d %s", callsPath, tt.name, res.StatusCode, body, tt.status, tt.want)
			}
			if len(f.asked) != 1 {
				t.Errorf("the use case was asked %+v, want once", f.asked)
			}
		})
	}
}

// A value of its parameter's type reaches the use case however it is
// written, and any other is 422 validation_failed on the parameter before
// the use case is asked: whatever the platform's check takes, the generated
// binding reads, so none is the 400 of a parameter that does not bind.
func TestAQueryValueIsReadOrRefused(t *testing.T) {
	const id = "0199a2b4-0000-7000-8000-0000000000a1"
	seven := 7
	for _, tt := range []struct {
		name           string
		asked          asked
		taken, refused []string
	}{
		{"api_token_id", asked{Caller: aliceID, TokenID: &tokenID},
			[]string{id, strings.ToUpper(id), strings.ReplaceAll(id, "-", ""), "{" + id + "}", "urn:uuid:" + id},
			[]string{"nrv_pat_x", "", "none", id[1:], id + "0", " " + id, "{" + id}},
		{"limit", asked{Caller: aliceID, Limit: &seven},
			[]string{"7", "+7", "007"}, []string{"x", "", " 7", "7.0", "7e0", "0x7", "7_0", "９", "9223372036854775808", "-9223372036854775809"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			for _, value := range tt.taken {
				f := &fakeList{}
				res, body := list(t, newServer(t, f), "?"+tt.name+"="+url.QueryEscape(value))
				if want := []asked{tt.asked}; res.StatusCode != http.StatusOK || !reflect.DeepEqual(f.asked, want) {
					t.Errorf("%s=%q = %d %s, asked %+v; want 200, asked %+v", tt.name, value, res.StatusCode, body, f.asked, want)
				}
			}
			for _, value := range tt.refused {
				f := &fakeList{}
				res, body := list(t, newServer(t, f), "?"+tt.name+"="+url.QueryEscape(value))
				var p struct {
					Code   string
					Errors []struct{ Field, Code string }
				}
				if err := json.Unmarshal([]byte(body), &p); err != nil || res.StatusCode != http.StatusUnprocessableEntity || p.Code != "validation_failed" ||
					len(p.Errors) != 1 || p.Errors[0].Field != tt.name || p.Errors[0].Code != "invalid_format" || len(f.asked) != 0 {
					t.Errorf("%s=%q = %d %s, asked %+v; want 422 invalid_format on it, never asked", tt.name, value, res.StatusCode, body, f.asked)
				}
			}
		})
	}
}

// fakeRecord is app.RecordCall: it keeps the context and the call it is
// handed.
type fakeRecord struct {
	ctx context.Context
	in  []app.CallInput
}

func (f *fakeRecord) Execute(ctx context.Context, in app.CallInput) {
	f.ctx = ctx
	f.in = append(f.in, in)
}

// The recorder hands the platform's call to the use case as it is, on the
// context it came with, authentication's actor in it (M8 P3a spec §2.7,
// R1): no rule of its own.
func TestTheRecorderHandsTheCallOnAsItIs(t *testing.T) {
	f := &fakeRecord{}
	ctx := shared.WithActor(context.Background(), shared.Actor{UserID: aliceID, APITokenID: tokenID})
	var recorder httpserver.CallRecorder = httpadapter.NewRecorder(f)
	recorder.Record(ctx, httpserver.Call{Method: "DELETE", Pattern: "DELETE /api/v0/api-tokens/{token_id}",
		Path: "/api/v0/api-tokens/0199a2b4-0000-7000-8000-0000000000a1", Status: 204, Duration: 1500 * time.Microsecond,
		ClientIP: netip.MustParseAddr("198.51.100.9"), UserAgent: "nerve-cli/1.0", RequestID: "req-2"})
	want := []app.CallInput{{Method: "DELETE", Pattern: "DELETE /api/v0/api-tokens/{token_id}",
		Path: "/api/v0/api-tokens/0199a2b4-0000-7000-8000-0000000000a1", Status: 204, Duration: 1500 * time.Microsecond,
		ClientIP: netip.MustParseAddr("198.51.100.9"), UserAgent: "nerve-cli/1.0", RequestID: "req-2"}}
	if !reflect.DeepEqual(f.in, want) {
		t.Errorf("handed %+v, want %+v", f.in, want)
	}
	if actor, err := shared.RequireActor(f.ctx); err != nil || actor.UserID != aliceID || actor.APITokenID != tokenID {
		t.Errorf("the context handed carries %+v, %v; want alice's token", actor, err)
	}
}
