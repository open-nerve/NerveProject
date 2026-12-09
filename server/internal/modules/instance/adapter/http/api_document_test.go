package httpadapter_test

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/instance/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

// document is written as make gen-web writes the real one: indented, its
// keys in the contract's order, no newline at the end. Encoding it again as
// JSON changes all three.
const document = "{\n  \"openapi\": \"3.1.0\",\n  \"info\": {\n    \"title\": \"Nerve API\",\n    \"version\": \"v0\"\n  }\n}"

// getDocument serves the module with document and answers a GET of
// /api/v0/openapi.json, with If-None-Match set to ifNoneMatch unless it is
// nil, checked against the contract. As the platform's chain does for every
// path under /api/, the response starts with Cache-Control: no-store, which
// the handler must replace (M8 P3b spec R4).
func getDocument(t *testing.T, ifNoneMatch *string) (*http.Response, string) {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger:           logger,
		Authenticator:    noAccounts{},
		PublicOperations: httpadapter.PublicOperations(),
		MaxBodyBytes:     1 << 20,
		RequestTimeout:   time.Second,
		IPv6PrefixLen:    64,
		Anonymous:        limit,
		Authenticated:    limit,
		AuthFailure:      limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, httpadapter.UseCases{GetAPIDocument: app.NewGetAPIDocument([]byte(document))})
	req := httptest.NewRequest(http.MethodGet, "/api/v0/openapi.json", nil)
	if ifNoneMatch != nil {
		req.Header.Set("If-None-Match", *ifNoneMatch)
	}
	rec := httptest.NewRecorder()
	rec.Header().Set("Cache-Control", "no-store")

	router.ServeHTTP(rec, req)
	res := rec.Result()

	apitest.Load(t).CheckResponse(t, req, res)
	body, _ := io.ReadAll(res.Body)
	return res, string(body)
}

// tagOf is the entity tag the use case gives document.
func tagOf(t *testing.T) string {
	t.Helper()
	return app.NewGetAPIDocument([]byte(document)).Execute().ETag
}

// Unless If-None-Match holds the document's tag, the answer is the document's
// bytes as they are, uncompressed, with the tag and Cache-Control: no-cache
// (M8 P3b spec §2.7, R4, R5): a tag that differs, a member that is no entity
// tag, and an empty field hold nothing.
func TestTheAPIDocumentIsAnsweredAsItIs(t *testing.T) {
	etag := tagOf(t)
	for _, tt := range []struct {
		name        string
		ifNoneMatch *string
	}{
		{"without If-None-Match", nil},
		{"another tag", ptr(`"0123abcd"`)},
		{"another weak tag", ptr(`W/"0123abcd"`)},
		{"the tag without its quotes", ptr(strings.Trim(etag, `"`))},
		{"an empty field", ptr("")},
	} {
		t.Run(tt.name, func(t *testing.T) {
			res, body := getDocument(t, tt.ifNoneMatch)

			if res.StatusCode != http.StatusOK || body != document {
				t.Errorf("answer = %d %q, want 200 with the document's bytes %q", res.StatusCode, body, document)
			}
			if got := res.Header.Get("Content-Type"); got != "application/json" {
				t.Errorf("Content-Type = %q, want application/json", got)
			}
			if got := res.Header.Get("Content-Encoding"); got != "" {
				t.Errorf("Content-Encoding = %q, want none: the document goes uncompressed", got)
			}
			assertRevalidated(t, res, etag)
		})
	}
}

// An If-None-Match that holds the document's tag answers 304 without a body,
// with the tag and Cache-Control: no-cache (M8 P3b spec §2.7, R4; RFC 9110
// §13.1.2): the tag, weak or strong, among others in a list, after a member
// that is no entity tag, between optional whitespace and empty members, or
// "*".
func TestAnIfNoneMatchHoldingTheTagAnswers304(t *testing.T) {
	etag := tagOf(t)
	for _, tt := range []struct{ name, ifNoneMatch string }{
		{"the tag", etag},
		{"the weak tag", "W/" + etag},
		{"a list holding it", `"0123abcd", ` + etag + `, W/"4567ef"`},
		{"after a member that is no tag", `0123abcd, ` + etag},
		{"whitespace and empty members", " ,\t" + `"0123abcd"` + " ,, W/" + etag + "\t, "},
		{"any", "*"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			res, body := getDocument(t, &tt.ifNoneMatch)

			if res.StatusCode != http.StatusNotModified || body != "" {
				t.Errorf("If-None-Match %q: answer = %d %q, want 304 without a body", tt.ifNoneMatch, res.StatusCode, body)
			}
			assertRevalidated(t, res, etag)
		})
	}
}

// assertRevalidated checks the two headers that the 200 and the 304 both
// carry: the document's tag, and Cache-Control: no-cache in place of the
// platform's no-store, as the only value.
func assertRevalidated(t *testing.T, res *http.Response, etag string) {
	t.Helper()
	if got := res.Header.Get("ETag"); got != etag {
		t.Errorf("ETag = %q, want %q", got, etag)
	}
	if got := res.Header.Values("Cache-Control"); len(got) != 1 || got[0] != "no-cache" {
		t.Errorf("Cache-Control = %q, want just no-cache", got)
	}
}

func ptr(s string) *string { return &s }
