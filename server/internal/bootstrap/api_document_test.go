package bootstrap

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"testing"
	"testing/fstest"

	"github.com/open-nerve/NerveProject/server/internal/platform/apidoc"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// GET /api/v0/openapi.json needs no token and no database (M8 P3b spec §2.7,
// R4–R6): the wired app answers the bytes platform/apidoc embeds, as they
// are and uncompressed, with their SHA-256 as ETag and Cache-Control:
// no-cache over the platform's no-store for /api/. The tag holds from one
// request to the next; sent back in If-None-Match, strong or weak, it
// answers 304 without a body and with the same two headers, and another tag
// gets the document again. If-None-Match sent on two lines, which the
// contract says to write on one, answers 400 bad_request naming it, under
// the platform's no-store (the generated binding; M8 P3b whole-branch
// review, observation 6), whatever tags the lines hold. Every answer follows
// the contract.
func TestServesTheAPIDocumentPublicly(t *testing.T) {
	t.Parallel()
	contract := apitest.Load(t)
	base := startApp(t, testConfig(t, unreachableDB, false), fstest.MapFS{})
	want := apidoc.OpenAPI()
	sum := sha256.Sum256(want)
	etag := `"` + hex.EncodeToString(sum[:]) + `"`
	fetch := func(t *testing.T, ifNoneMatch string) (*http.Response, []byte) {
		t.Helper()
		req := newRequest(t, http.MethodGet, base+"/api/v0/openapi.json", "", nil)
		if ifNoneMatch != "" {
			req.Header.Set("If-None-Match", ifNoneMatch)
		}
		res, body := send(t, req)
		contract.CheckResponse(t, req, res)
		if got := res.Header.Get("ETag"); got != etag {
			t.Errorf("ETag = %q, want the SHA-256 of the document %q", got, etag)
		}
		if got := res.Header.Values("Cache-Control"); len(got) != 1 || got[0] != "no-cache" {
			t.Errorf("Cache-Control = %q, want just no-cache", got)
		}
		return res, body
	}
	document := func(t *testing.T, ifNoneMatch string) {
		t.Helper()
		res, body := fetch(t, ifNoneMatch)
		if res.StatusCode != http.StatusOK || !bytes.Equal(body, want) {
			t.Errorf("answer = %d with %d bytes, want 200 with the %d bytes of apidoc.OpenAPI()", res.StatusCode, len(body), len(want))
		}
		if got := res.Header.Get("Content-Type"); got != "application/json" {
			t.Errorf("Content-Type = %q, want application/json", got)
		}
		if got := res.Header.Get("Content-Encoding"); got != "" || res.Uncompressed {
			t.Errorf("Content-Encoding = %q (decompressed by the client: %v), want none", got, res.Uncompressed)
		}
	}
	notModified := func(t *testing.T, ifNoneMatch string) {
		t.Helper()
		if res, body := fetch(t, ifNoneMatch); res.StatusCode != http.StatusNotModified || len(body) != 0 {
			t.Errorf("If-None-Match %s: answer = %d with %d bytes, want 304 without a body", ifNoneMatch, res.StatusCode, len(body))
		}
	}

	t.Run("without a token", func(t *testing.T) { document(t, "") })
	t.Run("again, with the same tag", func(t *testing.T) { document(t, "") })
	t.Run("holding the tag", func(t *testing.T) { notModified(t, etag) })
	t.Run("holding the weak tag", func(t *testing.T) { notModified(t, "W/"+etag) })
	t.Run("holding another tag", func(t *testing.T) { document(t, `"0123abcd"`) })
	t.Run("holding the tag on a second line", func(t *testing.T) {
		req := newRequest(t, http.MethodGet, base+"/api/v0/openapi.json", "", nil)
		req.Header.Add("If-None-Match", `"0123abcd"`)
		req.Header.Add("If-None-Match", etag)
		res, body := send(t, req)
		contract.CheckResponse(t, req, res)
		if res.StatusCode != http.StatusBadRequest || refusalOf(t, body, false) != "bad_request If-None-Match invalid_format" {
			t.Errorf("If-None-Match on two lines: answer = %d %s, want 400 bad_request naming If-None-Match", res.StatusCode, body)
		}
		if got := res.Header.Values("Cache-Control"); len(got) != 1 || got[0] != "no-store" {
			t.Errorf("Cache-Control = %q, want just the platform's no-store", got)
		}
		if got := res.Header.Get("ETag"); got != "" {
			t.Errorf("ETag = %q, want none on a refusal", got)
		}
	})
}
