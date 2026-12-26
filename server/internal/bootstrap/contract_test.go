package bootstrap

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// The whole-program tests (M2 design 3.6, 3.11): the wired app against the
// contract, operation by operation, so an operation added later is covered
// without a new test.

// 1. The union of the modules' public operations is the contract's
// security: [] operations.
func TestPublicOperationsAreTheContractsPublicOperations(t *testing.T) {
	t.Parallel()
	a := buildApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})
	assertPublicOperations(t, a)
}

func assertPublicOperations(t *testing.T, a *app) {
	t.Helper()
	contract := apitest.Load(t)
	var want []string
	for _, op := range contract.Operations() {
		if op.Public {
			want = append(want, op.Pattern())
		}
	}
	if got := slices.Sorted(slices.Values(a.publicOperations)); !slices.Equal(got, want) {
		t.Errorf("the modules declare the public operations %q; the contract has security: [] on %q", got, want)
	}
}

// 2. The routes registered under /api/v0 are the contract's operations: a
// route the contract does not describe fails here.
func TestAPIRoutesAreTheContractsOperations(t *testing.T) {
	t.Parallel()
	a := buildApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})
	assertAPIRoutes(t, a)
}

func assertAPIRoutes(t *testing.T, a *app) {
	t.Helper()
	contract := apitest.Load(t)
	var got []string
	for _, pattern := range a.router.Patterns() {
		path := pattern
		if _, rest, ok := strings.Cut(pattern, " "); ok {
			path = rest
		}
		if strings.HasPrefix(path, "/api/v0/") {
			got = append(got, pattern)
		}
	}
	slices.Sort(got)
	var want []string
	for _, op := range contract.Operations() {
		want = append(want, op.Pattern())
	}
	if !slices.Equal(got, want) {
		t.Errorf("routes under /api/v0 = %q, want the contract's operations %q", got, want)
	}
}

// 3. Every operation that is not public answers 401 without a token.
func TestOperationsThatNeedATokenAnswer401WithoutOne(t *testing.T) {
	t.Parallel()
	base := startApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})
	assertOperationsRequireToken(t, base)
}

func assertOperationsRequireToken(t *testing.T, base string) {
	t.Helper()
	contract := apitest.Load(t)
	for _, op := range contract.Operations() {
		if op.Public {
			continue
		}
		t.Run(op.Pattern(), func(t *testing.T) {
			req := newRequest(t, op.Method, base+op.Target(), "", nil)
			res, body := send(t, req)

			contract.CheckResponse(t, req, res)
			if res.StatusCode != http.StatusUnauthorized || problemCode(t, body) != "unauthorized" ||
				res.Header.Get("WWW-Authenticate") != "Bearer" {
				t.Errorf("answer = %d %s WWW-Authenticate %q, want 401 unauthorized Bearer",
					res.StatusCode, body, res.Header.Get("WWW-Authenticate"))
			}
		})
	}
}

// 4. Every operation with a JSON body answers a body that breaks its
// structure with 400 and every broken field, and lets null through where the
// schema allows it; a body that can be read two ways (a property twice, at
// the top and in the nested object; bytes that are not UTF-8) gets 400 too,
// before its structure is checked. Operations that need a token get a valid
// one, so the body check, not the authentication, answers.
func TestBodiesThatBreakTheStructureAnswer400(t *testing.T) {
	t.Parallel()
	contract := apitest.Load(t)
	base := startApp(t, testConfig(t, pgtest.NewDatabase(t), false), migrations.FS())
	token := registerAccount(t, contract, base, "body-cases@example.com").AccessToken

	for _, op := range contract.Operations() {
		if !op.HasJSONBody() {
			continue
		}
		for _, c := range op.BodyCases() {
			t.Run(op.Pattern()+"/"+c.Name, func(t *testing.T) {
				auth := token
				if op.Public {
					auth = ""
				}
				req := newRequest(t, op.Method, base+op.Target(), auth, c.Body)
				res, body := send(t, req)

				contract.CheckResponse(t, req, res)
				if c.Accepted {
					if res.StatusCode == http.StatusBadRequest {
						t.Errorf("%s = 400 %s, want it accepted", c.Body, body)
					}
					return
				}
				var p struct {
					Code   string                 `json:"code"`
					Errors []apitest.FieldProblem `json:"errors"`
				}
				if err := json.Unmarshal(body, &p); err != nil {
					t.Fatalf("decode %s: %v", body, err)
				}
				if res.StatusCode != http.StatusBadRequest || p.Code != "bad_request" || !slices.Equal(p.Errors, c.Fields) {
					t.Errorf("%s = %d %s, want 400 bad_request with %v", c.Body, res.StatusCode, body, c.Fields)
				}
			})
		}
	}
}

// The answer to a body that breaks the structure stays small, whatever the
// body (M2 design 3.11): each problem at a path of at most 256 bytes, at most
// 16 problems. The final review of codex-fixes sent these bodies to the
// anonymous login: 16 problems under one name of about 1 MiB, each repeating
// the name, got an answer of about 100 MB. 32 KiB holds 16 paths of 256
// bytes that the encoding writes 6 bytes each, with their messages.
func TestTheAnswerToABrokenBodyStaysSmall(t *testing.T) {
	t.Parallel()
	contract := apitest.Load(t)
	base := startApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})

	angles := strings.Repeat("<", 1<<20-400)
	var twice, notUTF8 []string
	for i := range 16 {
		key := fmt.Sprintf(`"k%02d"`, i)
		twice = append(twice, key+":1,"+key+":1")
		notUTF8 = append(notUTF8, key+":\"\xff\"")
	}
	tests := []struct {
		name string
		body string
	}{
		{"names twice under a name of 1 MiB", `{"` + angles + `":{` + strings.Join(twice, ",") + `}}`},
		{"strings that are not UTF-8 under a name of 1 MiB", `{"` + angles + `":{` + strings.Join(notUTF8, ",") + `}}`},
		{"names twice under 9,990 names of 90 bytes",
			strings.Repeat(`{"`+angles[:90]+`":`, 9990) + `{` + strings.Join(twice, ",") + `}` + strings.Repeat("}", 9990)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := newRequest(t, http.MethodPost, base+"/api/v0/auth/login", "", []byte(tt.body))
			res, body := send(t, req)

			// The answer is not printed: on a failure it may be 100 MB.
			contract.CheckResponse(t, req, res)
			var p struct {
				Code   string                 `json:"code"`
				Errors []apitest.FieldProblem `json:"errors"`
			}
			if err := json.Unmarshal(body, &p); err != nil {
				t.Fatalf("decode the answer of %d bytes: %v", len(body), err)
			}
			if res.StatusCode != http.StatusBadRequest || p.Code != "bad_request" || len(p.Errors) == 0 {
				t.Errorf("answer = %d %s with %d problems, want 400 bad_request with some", res.StatusCode, p.Code, len(p.Errors))
			}
			if len(body) > 32<<10 {
				t.Errorf("the answer is %d bytes, want at most 32 KiB", len(body))
			}
			longest := 0
			for _, f := range p.Errors {
				longest = max(longest, len(f.Field))
			}
			if longest > 256 {
				t.Errorf("a path of %d bytes, want at most 256", longest)
			}
			t.Logf("%s: %d bytes sent; answer %d, %d bytes, %d problems", tt.name, len(tt.body), res.StatusCode, len(body), len(p.Errors))
		})
	}
}

// So does the answer to values that break the domain's rules, each of which
// the domain names: it lists the first 500. A megabyte of them got 32 MB
// before. 128 KiB is about twice what 500 of the longest take.
func TestTheAnswerToManyWrongValuesStaysSmall(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	preferences := "/api/v0/me/projects/" + w.web.String() + "/preferences"
	megabyte := `["x"` + strings.Repeat(`,"x"`, 249_999) + `]`
	tests := []struct {
		name, method, target, body string
		field                      string // the name of the wrong value at a place
	}{
		{"saved filters", http.MethodPatch, preferences, `{"filters":{"label_id":` + megabyte + `}}`, "filters.label_id[%d]"},
		{"hidden tabs", http.MethodPatch, preferences, `{"navigation":{"default_tab":"views","hide_in_more_menu":` + megabyte + `}}`,
			"navigation.hide_in_more_menu[%d]"},
		{"conditions on a date", http.MethodGet, "/api/v0/workspaces/acme/issue-search?start_date=x" + strings.Repeat("&start_date=x", 9_999), "",
			"start_date[%d]"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var sent []byte
			if tt.body != "" {
				sent = []byte(tt.body)
			}
			req := newRequest(t, tt.method, w.base+tt.target, w.tokens["alice"], sent)
			res, body := send(t, req)

			// Checked first, as what follows prints the answer when it fails.
			if len(body) > 128<<10 {
				t.Fatalf("the answer is %d bytes, want at most 128 KiB", len(body))
			}
			w.contract.CheckResponse(t, req, res)
			p := problemOf(t, body)
			if res.StatusCode != http.StatusUnprocessableEntity || p.Code != "validation_failed" || len(p.Errors) != 500 {
				t.Fatalf("answer = %d %s with %d problems, want 422 validation_failed with 500", res.StatusCode, p.Code, len(p.Errors))
			}
			for i, f := range p.Errors {
				if want := fmt.Sprintf(tt.field, i); f.Field != want {
					t.Fatalf("problem %d is of %s, want %s", i, f.Field, want)
				}
			}
		})
	}
}

// 5. The path and the query of every operation are held to the contract (M2
// design 3.11): a path parameter that is not text or not of its type, a
// required query parameter left out and a query that does not decode are
// 400; a query parameter the operation does not declare, that is given
// twice, or whose value is not of its type, a boolean, an integer or a UUID,
// are 422. Each names its parameter, before authentication (3.6): no token
// is sent.
func TestParametersThatBreakTheContractAreRefused(t *testing.T) {
	t.Parallel()
	contract := apitest.Load(t)
	base := startApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})
	statuses := map[string]int{"bad_request": http.StatusBadRequest, "validation_failed": http.StatusUnprocessableEntity}

	for _, op := range contract.Operations() {
		for _, c := range op.ParamCases() {
			t.Run(op.Pattern()+"/"+c.Name, func(t *testing.T) {
				req := newRequest(t, op.Method, base+c.Target, "", nil)
				res, body := send(t, req)

				contract.CheckResponse(t, req, res)
				p := problemOf(t, body)
				var got, want []apitest.FieldProblem
				for _, f := range p.Errors {
					got = append(got, apitest.FieldProblem{Field: f.Field, Code: f.Code})
				}
				if c.Field != "" {
					want = append(want, apitest.FieldProblem{Field: c.Field, Code: c.Code})
				}
				if res.StatusCode != statuses[c.Problem] || p.Code != c.Problem || !slices.Equal(got, want) {
					t.Errorf("%s = %d %s, want %d %s with %v", c.Target, res.StatusCode, body, statuses[c.Problem], c.Problem, want)
				}
			})
		}
	}
}

// Every query parameter the contract declares is taken, one that repeats
// more than once: the request gets past its parameters, so an operation
// that needs a token asks for it.
func TestEveryDeclaredParameterIsTaken(t *testing.T) {
	t.Parallel()
	contract := apitest.Load(t)
	base := startApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})

	for _, op := range contract.Operations() {
		if op.FullTarget() == op.Path {
			continue
		}
		t.Run(op.Pattern(), func(t *testing.T) {
			req := newRequest(t, op.Method, base+op.FullTarget(), "", nil)
			res, body := send(t, req)

			contract.CheckResponse(t, req, res)
			if res.StatusCode == http.StatusBadRequest || res.StatusCode == http.StatusUnprocessableEntity {
				t.Errorf("%s = %d %s, want its parameters taken", op.FullTarget(), res.StatusCode, body)
			}
			if !op.Public && res.StatusCode != http.StatusUnauthorized {
				t.Errorf("%s = %d %s, want 401 without a token", op.FullTarget(), res.StatusCode, body)
			}
		})
	}
}

// Every operation's default response, the problem, declares the two headers
// a problem may carry: Retry-After and WWW-Authenticate. Each module declares
// its own Problem response (spec P2 3 item 13), so a module that leaves one
// out fails here.
func TestEveryProblemResponseDeclaresItsHeaders(t *testing.T) {
	t.Parallel()
	contract := apitest.Load(t)

	for _, op := range contract.Operations() {
		for _, header := range []string{"Retry-After", "WWW-Authenticate"} {
			if !slices.Contains(op.ProblemHeaders, header) {
				t.Errorf("%s: the default response declares %q, want %s among them", op.Pattern(), op.ProblemHeaders, header)
			}
		}
	}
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

// problemOf is body, a problem, decoded: the readers below read it.
func problemOf(t *testing.T, body []byte) httpserver.Problem {
	t.Helper()
	var p httpserver.Problem
	if err := json.Unmarshal(body, &p); err != nil {
		t.Fatalf("decode problem %s: %v", body, err)
	}
	return p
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
