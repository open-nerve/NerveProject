package bootstrap

import (
	"bytes"
	"cmp"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// call sends a request that the contract allows and returns its status and
// body.
func call(t *testing.T, contract *apitest.Contract, method, url, token, body string) (int, string) {
	t.Helper()
	var b []byte
	if body != "" {
		b = []byte(body)
	}
	req := newRequest(t, method, url, token, b)
	contract.CheckRequest(t, req)
	res, out := send(t, req)
	contract.CheckResponse(t, req, res)
	return res.StatusCode, string(out)
}

// client is more patient than any world's server: a request that takes too
// long is ended by the limits of the world it is sent to.
var client = &http.Client{Timeout: time.Minute}

// createPAT makes a personal access token with the bearer token given.
func createPAT(t *testing.T, contract *apitest.Contract, base, bearer string) pat {
	t.Helper()
	req := newRequest(t, http.MethodPost, base+"/api/v0/me/api-tokens", bearer, []byte(`{"label":"ci"}`))
	contract.CheckRequest(t, req)
	res, body := send(t, req)
	contract.CheckResponse(t, req, res)
	var created pat
	if err := json.Unmarshal(body, &created); err != nil || res.StatusCode != http.StatusCreated || !strings.HasPrefix(created.Token, "nrv_pat_") {
		t.Fatalf("POST /me/api-tokens = %d %s, want 201 with a token", res.StatusCode, body)
	}
	return created
}

// authTokens is the AuthTokens answer.
type authTokens struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
}

// registerAccount signs up email through the app and returns its tokens.
func registerAccount(t *testing.T, contract *apitest.Contract, base, email string) authTokens {
	t.Helper()
	req := newRequest(t, http.MethodPost, base+"/api/v0/auth/register", "",
		[]byte(`{"email":"`+email+`","password":"Tr0ub4dor&3"}`))
	contract.CheckRequest(t, req)
	res, body := send(t, req)
	contract.CheckResponse(t, req, res)
	var tokens authTokens
	if res.StatusCode != http.StatusCreated || json.Unmarshal(body, &tokens) != nil {
		t.Fatalf("register %s = %d %s, want 201 with tokens", email, res.StatusCode, body)
	}
	return tokens
}

// newRequest builds a request with an optional bearer token and JSON body.
func newRequest(t *testing.T, method, url, token string, body []byte) *http.Request {
	t.Helper()
	var r io.Reader
	if body != nil {
		r = bytes.NewReader(body)
	}
	req, err := http.NewRequest(method, url, r)
	if err != nil {
		t.Fatal(err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return req
}

// send sends req and returns the response with its body read.
func send(t *testing.T, req *http.Request) (*http.Response, []byte) {
	t.Helper()
	res, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(res.Body)
	_ = res.Body.Close()
	if err != nil {
		t.Fatal(err)
	}
	res.Body = io.NopCloser(bytes.NewReader(body))
	return res, body
}

func problemCode(t *testing.T, body []byte) string {
	t.Helper()
	return problemOf(t, body).Code
}

// oneError is the one error of a problem body, as "field code"; "" when
// the body holds none or more than one, which no refusal matches.
func oneError(t *testing.T, body []byte) string {
	t.Helper()
	p := problemOf(t, body)
	if len(p.Errors) != 1 {
		return ""
	}
	return p.Errors[0].Field + " " + p.Errors[0].Code
}

// refusalOf is a problem body as a refusal is compared: its code, then each
// of its field errors as "field code", followed, when messages is true, by
// ": " and its message, the errors apart by "; ". So
// "project.label_name_taken", "validation_failed parent_id not_allowed",
// or with messages "validation_failed parent_id not_allowed: must be a
// label without a parent: labels have two levels".
func refusalOf(t *testing.T, body []byte, messages bool) string {
	t.Helper()
	p := problemOf(t, body)
	if len(p.Errors) == 0 {
		return p.Code
	}
	errs := make([]string, len(p.Errors))
	for i, e := range p.Errors {
		errs[i] = e.Field + " " + e.Code
		if messages {
			errs[i] += ": " + e.Message
		}
	}
	return p.Code + " " + strings.Join(errs, "; ")
}

// Check complete keys at every envelope level, including [] versus null.
func listKeys(t *testing.T, raw []byte, keys ...string) map[string]json.RawMessage {
	t.Helper()
	var obj map[string]json.RawMessage
	if err := json.Unmarshal(raw, &obj); err != nil {
		t.Fatal(err, string(raw))
	}
	got := make([]string, 0, len(obj))
	for k := range obj {
		got = append(got, k)
	}
	slices.Sort(got)
	slices.Sort(keys)
	if !slices.Equal(got, keys) {
		t.Fatalf("keys %v want %v: %s", got, keys, raw)
	}
	return obj
}

// reply is the answer to a request replyTo sent: its status, its problem's
// code, its Retry-After, how long it took and when it came, or the error
// that ended it.
type reply struct {
	status int
	code   string
	retry  string
	took   time.Duration
	at     time.Time
	err    error
}

// String is the reply as the failures name it: its status, code and
// Retry-After, those it has.
func (r reply) String() string {
	if r.err != nil {
		return r.err.Error()
	}
	return strings.TrimSpace(strconv.Itoa(r.status) + " " + r.code + " " + r.retry)
}

// receiveWithin fails the test unless ch yields within limit.
func receiveWithin[T any](t *testing.T, ch <-chan T, limit time.Duration, what string) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(limit):
		t.Fatalf("no %s within %s", what, limit)
	}
	var zero T
	return zero
}

func problemObject(t *testing.T, raw string) map[string]any {
	t.Helper()
	var obj map[string]any
	decodeAnswer(t, raw, &obj)
	return obj
}

// decodeAnswer decodes a cell's answer into v for a row's check.
func decodeAnswer(t *testing.T, answer string, v any) {
	t.Helper()
	if err := json.Unmarshal([]byte(answer), v); err != nil {
		t.Fatalf("the answer %s: %v", answer, err)
	}
}

// accountID is the id of the account whose access token is token.
func accountID(t *testing.T, contract *apitest.Contract, base, token string) uuid.UUID {
	t.Helper()
	status, body := call(t, contract, http.MethodGet, base+"/api/v0/me", token, "")
	var me struct {
		ID uuid.UUID `json:"id"`
	}
	if status != http.StatusOK {
		t.Fatalf("GET /api/v0/me = %d %s", status, body)
	}
	decodeAnswer(t, body, &me)
	return me.ID
}

// answer is what a request sent in the background got.
type answer struct {
	res  *http.Response
	body []byte
	err  error
}

// sendInBackground sends req with the tests' client and hands over its
// answer, the body read and put back.
func sendInBackground(req *http.Request) <-chan answer {
	answered := make(chan answer, 1)
	go func() {
		res, err := client.Do(req)
		if err != nil {
			answered <- answer{err: err}
			return
		}
		body, err := io.ReadAll(res.Body)
		_ = res.Body.Close()
		res.Body = io.NopCloser(bytes.NewReader(body))
		answered <- answer{res, body, err}
	}()
	return answered
}

// wantBusy checks that res, the answer to req with body, is as the
// contract declares it and is 503 server_busy with Retry-After: 1.
func (w issueWorld) wantBusy(t *testing.T, what string, req *http.Request, res *http.Response, body []byte) {
	t.Helper()
	w.contract.CheckResponse(t, req, res)
	if res.StatusCode != http.StatusServiceUnavailable || problemCode(t, body) != shared.CodeServerBusy || res.Header.Get("Retry-After") != "1" {
		t.Errorf("%s = %d %s, Retry-After %q; want 503 server_busy, Retry-After 1", what, res.StatusCode, body, res.Header.Get("Retry-After"))
	}
}

// replyTo sends method path with body as alice. It touches no test: the
// goroutines that send at once call it.
func (w issueWorld) replyTo(method, path, body string, observed ...*requestProbe) reply {
	req, err := http.NewRequest(method, w.base+path, strings.NewReader(body))
	if err != nil {
		return reply{err: err}
	}
	if len(observed) > 0 {
		req.Header.Set("X-Request-Id", observed[0].id)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+w.tokens["alice"])
	start := time.Now()
	res, err := client.Do(req)
	if err != nil {
		return reply{took: time.Since(start), err: err}
	}
	defer func() { _ = res.Body.Close() }()
	got, err := io.ReadAll(res.Body)
	r := reply{status: res.StatusCode, retry: res.Header.Get("Retry-After"), took: time.Since(start), at: time.Now(), err: err}
	var problem struct{ Code string }
	if r.status >= 400 && json.Unmarshal(got, &problem) == nil {
		r.code = problem.Code
	}
	return r
}

var idInText = regexp.MustCompile(`[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}`)

// caseName is a request, or a query of one, as its test case's name: each id
// in it by what names calls it, "id" when it is not there. A name with the id
// itself is another at each run, which says neither whose it is nor what to
// give -run.
func caseName(request string, names map[uuid.UUID]string) string {
	return idInText.ReplaceAllStringFunc(strings.TrimSpace(request), func(id string) string { return cmp.Or(names[uuid.MustParse(id)], "id") })
}
