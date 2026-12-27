package httpadapter_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var tokenID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000003")

type fakeListTokens struct {
	calls  int
	limit  *int
	cursor *string
	page   app.APITokenPage
	err    error
}

func (f *fakeListTokens) Execute(_ context.Context, limit *int, cursor *string) (app.APITokenPage, error) {
	f.calls++
	f.limit, f.cursor = limit, cursor
	return f.page, f.err
}

type fakeCreateToken struct {
	calls   int
	spec    domain.APITokenSpec
	created app.CreatedAPIToken
	err     error
}

func (f *fakeCreateToken) Execute(_ context.Context, spec domain.APITokenSpec) (app.CreatedAPIToken, error) {
	f.calls++
	f.spec = spec
	return f.created, f.err
}

type fakeRevokeToken struct {
	calls int
	id    uuid.UUID
	err   error
}

func (f *fakeRevokeToken) Execute(_ context.Context, id uuid.UUID) error {
	f.calls++
	f.id = id
	return f.err
}

// withToken is req with the bearer token fakeAuth accepts.
func withToken(req *http.Request) *http.Request {
	req.Header.Set("Authorization", "Bearer valid")
	return req
}

func TestCreateAPITokenAnswers201WithTheToken(t *testing.T) {
	expires := created.Add(7 * 24 * time.Hour)
	create := &fakeCreateToken{created: app.CreatedAPIToken{
		APIToken: domain.APIToken{ID: tokenID, Label: "deploy", Description: "ci", ExpiresAt: &expires, CreatedAt: created},
		Token:    "nrv_pat_x",
	}}
	req := withToken(postJSON("/api/v0/me/api-tokens", `{"label":"deploy","description":"ci","expires_at":"2026-10-02T10:00:00.123456Z"}`))
	apitest.Load(t).CheckRequest(t, req)

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{CreateAPIToken: create}), req)

	want := `{"created_at":"2026-09-25T10:00:00.123456Z","description":"ci","expires_at":"2026-10-02T10:00:00.123456Z",` +
		`"id":"` + tokenID.String() + `","label":"deploy","last_used_at":null,"token":"nrv_pat_x"}` + "\n"
	if res.StatusCode != http.StatusCreated || body != want {
		t.Errorf("POST /me/api-tokens = %d %s, want 201 %s", res.StatusCode, body, want)
	}
	if s := create.spec; s.Label == nil || *s.Label != "deploy" || s.Description != "ci" || s.ExpiresAt == nil || !s.ExpiresAt.Equal(expires) {
		t.Errorf("use case got %+v, want the label, description and expiry sent", s)
	}
}

// Absent fields and a null expiry reach the use case as absent: a
// generated label, no description, no expiry.
func TestCreateAPITokenWithoutFields(t *testing.T) {
	for _, body := range []string{`{}`, `{"expires_at":null}`} {
		t.Run("POST "+body, func(t *testing.T) {
			create := &fakeCreateToken{created: app.CreatedAPIToken{APIToken: domain.APIToken{ID: tokenID, Label: "l", CreatedAt: created}, Token: "nrv_pat_x"}}

			res, out := apitest.Do(t, newServer(t, httpadapter.UseCases{CreateAPIToken: create}), withToken(postJSON("/api/v0/me/api-tokens", body)))

			if res.StatusCode != http.StatusCreated || !strings.Contains(out, `"expires_at":null`) {
				t.Errorf("POST %s = %d %s, want 201 with a null expiry", body, res.StatusCode, out)
			}
			if s := create.spec; s.Label != nil || s.Description != "" || s.ExpiresAt != nil {
				t.Errorf("POST %s: use case got %+v, want nothing set", body, s)
			}
		})
	}
}

func TestCreateAPITokenInvalid(t *testing.T) {
	create := &fakeCreateToken{err: shared.Invalid(shared.FieldError{Field: "expires_at", Code: shared.FieldMustBeFuture, Message: "must be in the future"})}

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{CreateAPIToken: create}), withToken(postJSON("/api/v0/me/api-tokens", `{"expires_at":"2020-01-01T00:00:00Z"}`)))

	if res.StatusCode != http.StatusUnprocessableEntity || !strings.Contains(body, `"field":"expires_at","code":"must_be_future"`) {
		t.Errorf("response = %d %s, want 422 on expires_at", res.StatusCode, body)
	}
}

// Each field of a listed token is answered: one token has every field set,
// the other every nullable field null.
func TestListAPITokens(t *testing.T) {
	used, expires := created.Add(time.Hour), created.Add(7*24*time.Hour)
	unused := uuid.MustParse("0199a2b4-0000-7000-8000-000000000004")
	list := &fakeListTokens{page: app.APITokenPage{
		Tokens: []domain.APIToken{
			{ID: tokenID, Label: "deploy", Description: "ci", ExpiresAt: &expires, LastUsedAt: &used, CreatedAt: created},
			{ID: unused, Label: "spare", CreatedAt: created},
		},
		NextCursor: "next",
	}}
	req := withToken(httptest.NewRequest(http.MethodGet, "/api/v0/me/api-tokens?limit=2&cursor=abc", nil))
	apitest.Load(t).CheckRequest(t, req)

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListAPITokens: list}), req)

	want := `{"data":[{"created_at":"2026-09-25T10:00:00.123456Z","description":"ci","expires_at":"2026-10-02T10:00:00.123456Z","id":"` + tokenID.String() +
		`","label":"deploy","last_used_at":"2026-09-25T11:00:00.123456Z"},` +
		`{"created_at":"2026-09-25T10:00:00.123456Z","description":"","expires_at":null,"id":"` + unused.String() +
		`","label":"spare","last_used_at":null}],"next_cursor":"next"}` + "\n"
	if res.StatusCode != http.StatusOK || body != want {
		t.Errorf("GET /me/api-tokens = %d %s, want 200 %s", res.StatusCode, body, want)
	}
	if list.limit == nil || *list.limit != 2 || list.cursor == nil || *list.cursor != "abc" {
		t.Errorf("use case got limit %v cursor %v, want 2 and abc", list.limit, list.cursor)
	}
}

// Without parameters the use case gets neither; the last page's cursor is
// null.
func TestListAPITokensFirstAndLastPage(t *testing.T) {
	list := &fakeListTokens{page: app.APITokenPage{Tokens: []domain.APIToken{}}}

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListAPITokens: list}), withToken(httptest.NewRequest(http.MethodGet, "/api/v0/me/api-tokens", nil)))

	if want := `{"data":[],"next_cursor":null}` + "\n"; res.StatusCode != http.StatusOK || body != want {
		t.Errorf("GET /me/api-tokens = %d %s, want 200 %s", res.StatusCode, body, want)
	}
	if list.limit != nil || list.cursor != nil {
		t.Errorf("use case got limit %v cursor %v, want neither", list.limit, list.cursor)
	}
}

// The handler exit: limit out of range is 422, a foreign cursor 400.
func TestListAPITokensProblems(t *testing.T) {
	tests := []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"limit out of range", shared.Invalid(shared.FieldError{Field: "limit", Code: shared.FieldOutOfRange, Message: "must be between 1 and 100"}),
			422, `"code":"validation_failed"`},
		{"foreign cursor", shared.InvalidCursor(), 400, `"errors":[{"field":"cursor","code":"invalid_format"`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListAPITokens: &fakeListTokens{err: tt.err}}),
				withToken(httptest.NewRequest(http.MethodGet, "/api/v0/me/api-tokens?limit=0", nil)))

			if res.StatusCode != tt.status || !strings.Contains(body, tt.want) {
				t.Errorf("response = %d %s, want %d with %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}

func TestRevokeAPIToken(t *testing.T) {
	revoke := &fakeRevokeToken{}
	req := withToken(httptest.NewRequest(http.MethodDelete, "/api/v0/api-tokens/"+tokenID.String(), nil))
	apitest.Load(t).CheckRequest(t, req)

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{RevokeAPIToken: revoke}), req)

	if res.StatusCode != http.StatusNoContent || body != "" || revoke.id != tokenID {
		t.Errorf("DELETE /api-tokens/{id} = %d %q, use case got %v; want 204 for %v", res.StatusCode, body, revoke.id, tokenID)
	}
}

func TestRevokeAnAPITokenThatIsNotTheCallers(t *testing.T) {
	revoke := &fakeRevokeToken{err: domain.ErrAPITokenNotFound}

	res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{RevokeAPIToken: revoke}), withToken(httptest.NewRequest(http.MethodDelete, "/api/v0/api-tokens/"+tokenID.String(), nil)))

	if res.StatusCode != http.StatusNotFound || !strings.Contains(body, `"code":"identity.api_token_not_found"`) {
		t.Errorf("response = %d %s, want 404 identity.api_token_not_found", res.StatusCode, body)
	}
}

// A parameter that is not of its type (M0-P3 handoff 2) is named in the
// answer, without Go's words: 422 for one in the query, 400 for one in the
// path. Without a token it is the same, not 401: the parameters are read
// before authentication (M2 design 3.6). With a valid token, the use case,
// which would run if they were let through, never does.
func TestParametersOfAnotherType(t *testing.T) {
	const inQuery = `{"status":422,"code":"validation_failed","title":"Unprocessable Entity","detail":"The request has invalid values.",` +
		`"errors":[{"field":"limit","code":"invalid_format","message":"must be an integer"}]}`
	const inPath = `{"status":400,"code":"bad_request","title":"Bad Request","detail":"The request parameters do not match the API description.",` +
		`"errors":[{"field":"token_id","code":"invalid_format","message":"has the wrong type or format"}]}`
	tests := []struct {
		name, method, target string
		token                bool
		status               int
		want                 string
	}{
		{"limit not an integer, no token", http.MethodGet, "/api/v0/me/api-tokens?limit=abc", false, http.StatusUnprocessableEntity, inQuery},
		{"limit not an integer, valid token", http.MethodGet, "/api/v0/me/api-tokens?limit=abc", true, http.StatusUnprocessableEntity, inQuery},
		{"token_id not a uuid, no token", http.MethodDelete, "/api/v0/api-tokens/not-a-uuid", false, http.StatusBadRequest, inPath},
		{"token_id not a uuid, valid token", http.MethodDelete, "/api/v0/api-tokens/not-a-uuid", true, http.StatusBadRequest, inPath},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			list, revoke := &fakeListTokens{}, &fakeRevokeToken{}
			req := httptest.NewRequest(tt.method, tt.target, nil)
			if tt.token {
				req = withToken(req)
			}

			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{ListAPITokens: list, RevokeAPIToken: revoke}), req)

			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("response = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
			if list.calls+revoke.calls != 0 {
				t.Errorf("the use case ran %d times, want never", list.calls+revoke.calls)
			}
		})
	}
}
