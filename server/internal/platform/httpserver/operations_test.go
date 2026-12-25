package httpserver

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/paramshape"
)

const shelfRoute = "GET /api/v0/shelves/{shelf}/things"

// mountShelf registers one operation on a router the way a module's
// generated code does: through api.Operations, behind api's middlewares. The
// second result is the query the handler was given, nil while it was not
// reached.
func mountShelf(t *testing.T, api *API) (*Router, *url.Values) {
	t.Helper()
	var got url.Values
	var h http.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = QueryFrom(r.Context())
		w.WriteHeader(http.StatusNoContent)
	})
	for _, m := range api.Middlewares(thingBody()) {
		h = m(h)
	}
	router := NewRouter(slog.New(slog.DiscardHandler))
	operations := api.Operations(router, paramshape.Table{shelfRoute: {"archived": {Type: paramshape.Boolean}, "day": {Repeats: true}, "limit": {Type: paramshape.Integer}}})
	operations.HandleFunc(shelfRoute, h.ServeHTTP)
	return router, &got
}

// A request's path and query are held to the API description before
// anything else reads them: a request that breaks it is told so whatever
// its token, like one whose parameters do not bind, and neither the
// authentication nor the handler sees it.
func TestOperationsCheckTheParametersFirst(t *testing.T) {
	tests := []struct {
		name, target string
		status       int
		problem      Problem
	}{
		{"an unknown parameter", "/api/v0/shelves/a/things?page=2", http.StatusUnprocessableEntity,
			Problem{Status: 422, Code: "validation_failed", Title: "Unprocessable Entity", Detail: "The request has invalid values.",
				Errors: []FieldError{{Field: "page", Code: "not_allowed", Message: "is not a parameter of this operation"}}}},
		{"a value that is not of its type", "/api/v0/shelves/a/things?limit=x", http.StatusUnprocessableEntity,
			Problem{Status: 422, Code: "validation_failed", Title: "Unprocessable Entity", Detail: "The request has invalid values.",
				Errors: []FieldError{{Field: "limit", Code: "invalid_format", Message: "must be an integer"}}}},
		{"a query that does not decode", "/api/v0/shelves/a/things?archived=true;day=1", http.StatusBadRequest,
			Problem{Status: 400, Code: "bad_request", Title: "Bad Request", Detail: "The request query could not be decoded."}},
		{"a path that is not text", "/api/v0/shelves/a%00/things", http.StatusBadRequest,
			Problem{Status: 400, Code: "bad_request", Title: "Bad Request", Detail: "The request parameters do not match the API description.",
				Errors: []FieldError{{Field: "shelf", Code: "invalid_format", Message: "has the wrong type or format"}}}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			auth := &fakeAuth{}
			router, got := mountShelf(t, newTestAPI(t, auth, slog.New(slog.DiscardHandler)))

			rec := serve(router, httptest.NewRequest(http.MethodGet, tt.target, nil))

			if p := decodeProblem(t, rec); rec.Code != tt.status || !reflect.DeepEqual(p, tt.problem) {
				t.Errorf("response = %d %+v, want %d %+v", rec.Code, p, tt.status, tt.problem)
			}
			if auth.calls != 0 || *got != nil {
				t.Errorf("authenticated %d times, the handler got %v; want neither", auth.calls, *got)
			}
		})
	}
}

// A request that keeps to it goes on, its query decoded in its context; the
// router knows the operation, and answers 404 for a path of none, whatever
// its query and its bytes.
func TestOperationsPassOnWhatTheDescriptionTakes(t *testing.T) {
	router, got := mountShelf(t, newTestAPI(t, &fakeAuth{}, slog.New(slog.DiscardHandler)))
	r := httptest.NewRequest(http.MethodGet, "/api/v0/shelves/a/things?day=1&archived=true&day=%32", nil)
	r.Header.Set("Authorization", "Bearer tok")

	if rec := serve(router, r); rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d %s, want 204", rec.Code, rec.Body)
	}
	if want := (url.Values{"archived": {"true"}, "day": {"1", "2"}}); !reflect.DeepEqual(*got, want) {
		t.Errorf("QueryFrom() = %v, want %v", *got, want)
	}
	if !slices.Contains(router.Patterns(), shelfRoute) {
		t.Errorf("Patterns() = %v, want %s among them", router.Patterns(), shelfRoute)
	}
	if rec := serve(router, httptest.NewRequest(http.MethodGet, "/api/v0/shelves/%00?page=2", nil)); rec.Code != http.StatusNotFound {
		t.Errorf("a path of no operation = %d, want 404", rec.Code)
	}
}
