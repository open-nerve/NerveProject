package webui

import (
	"io/fs"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

const indexHTML = "<!doctype html><title>Nerve</title>"

// built mirrors the layout of web/apps/web/build/client.
var built = fstest.MapFS{
	".gitkeep":                  {},
	"index.html":                {Data: []byte(indexHTML)},
	"site.webmanifest.json":     {Data: []byte(`{"name":"Nerve"}`)},
	"icons/icon-192x192.png":    {Data: []byte("\x89PNG\r\n\x1a\n")},
	"assets/entry.client-a1.js": {Data: []byte("export {};")},
	"assets/globals-b2.css":     {Data: []byte("body{}")},
	"assets/.hidden":            {Data: []byte("secret")},
}

func serve(h http.Handler, method, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

// wantResponse checks status, Content-Type, Cache-Control and body.
func wantResponse(t *testing.T, rec *httptest.ResponseRecorder, target string, status int, contentType, cacheControl, body string) {
	t.Helper()
	if rec.Code != status {
		t.Errorf("%s: status = %d, want %d", target, rec.Code, status)
	}
	sent := rec.Result().Header // as the status went out, not as set after it
	if got := sent.Get("Content-Type"); got != contentType {
		t.Errorf("%s: Content-Type = %q, want %q", target, got, contentType)
	}
	if got := sent.Get("Cache-Control"); got != cacheControl {
		t.Errorf("%s: Cache-Control = %q, want %q", target, got, cacheControl)
	}
	if got := rec.Body.String(); got != body {
		t.Errorf("%s: body = %q, want %q", target, got, body)
	}
}

func TestServesIndexAtRoot(t *testing.T) {
	rec := serve(localHandler(t, built), http.MethodGet, "/")

	wantResponse(t, rec, "/", http.StatusOK, "text/html; charset=utf-8", "no-cache", indexHTML)
}

func TestPagePathsFallBackToIndex(t *testing.T) {
	h := localHandler(t, built)
	for _, target := range []string{
		"/sign-up",
		"/acme/projects/0199f1c2-7a1b-7c3d-8e4f-5a6b7c8d9e0f/issues",
		"/acme/settings/",
		"/icons",         // a directory, not a file
		"/.gitkeep",      // hidden files are never served
		"/favicon.ico",   // no such file outside assets/
		"/acme?tab=home", // the query does not matter
	} {
		wantResponse(t, serve(h, http.MethodGet, target), target, http.StatusOK, "text/html; charset=utf-8", "no-cache", indexHTML)
	}
}

func TestServesFilesWithCachePolicy(t *testing.T) {
	h := localHandler(t, built)
	tests := []struct {
		target, contentType, cacheControl, body string
	}{
		// Vite content-hashes everything under assets/: a changed file gets a new name.
		{"/assets/entry.client-a1.js", "text/javascript; charset=utf-8", "public, max-age=31536000, immutable", "export {};"},
		{"/assets/globals-b2.css", "text/css; charset=utf-8", "public, max-age=31536000, immutable", "body{}"},
		// Files copied from public/ keep their names, so they are revalidated.
		{"/site.webmanifest.json", "application/json", "no-cache", `{"name":"Nerve"}`},
		{"/icons/icon-192x192.png", "image/png", "no-cache", "\x89PNG\r\n\x1a\n"},
	}
	for _, tt := range tests {
		wantResponse(t, serve(h, http.MethodGet, tt.target), tt.target, http.StatusOK, tt.contentType, tt.cacheControl, tt.body)
	}
}

// A file that is revalidated has an ETag of its content: asked with it, nerve
// answers 304 without the file, and asked with another build's, the whole
// file. A page path has index.html's; a hashed file, never revalidated, none.
func TestRevalidatedFilesAnswer304WhileTheyAreTheSame(t *testing.T) {
	changed := maps.Clone(built)
	changed["index.html"] = &fstest.MapFile{Data: []byte(indexHTML + "<!-- the next build -->")}
	h, next := localHandler(t, built), localHandler(t, changed)
	ask := func(h http.Handler, target, tag string) *http.Response {
		r := httptest.NewRequest(http.MethodGet, target, nil)
		if tag != "" {
			r.Header.Set("If-None-Match", tag)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		return rec.Result()
	}
	index := ask(h, "/", "").Header.Get("ETag")
	for _, target := range []string{"/", "/acme/projects", "/site.webmanifest.json", "/icons/icon-192x192.png"} {
		tag := ask(h, target, "").Header.Get("ETag")
		if again := ask(h, target, tag); tag == "" || again.StatusCode != http.StatusNotModified || again.ContentLength > 0 ||
			again.Header.Get("Cache-Control") != "no-cache" {
			t.Errorf("GET %s again with its ETag %q = %d, %d bytes, Cache-Control %q; want 304 and no-cache", target, tag, again.StatusCode,
				again.ContentLength, again.Header.Get("Cache-Control"))
		}
	}
	if page := ask(h, "/acme/projects", "").Header.Get("ETag"); page != index {
		t.Errorf("a page path's ETag = %q, want index.html's %q", page, index)
	}
	if res := ask(next, "/", index); res.StatusCode != http.StatusOK || res.Header.Get("ETag") == index {
		t.Errorf("the next build's index.html asked with the last's ETag = %d, ETag %q; want 200 and another than %q", res.StatusCode,
			res.Header.Get("ETag"), index)
	}
	if tag := ask(h, "/assets/globals-b2.css", "").Header.Get("ETag"); tag != "" {
		t.Errorf("a hashed file's ETag = %q, want none", tag)
	}
}

// A missing hashed file (for example a chunk of an older build) must fail as
// a missing file: answering index.html would hand HTML to a script loader.
func TestMissingAssetsAre404(t *testing.T) {
	h := localHandler(t, built)
	for _, target := range []string{"/assets/entry.client-old.js", "/assets/", "/assets", "/assets/.hidden"} {
		rec := serve(h, http.MethodGet, target)
		if rec.Code != http.StatusNotFound || strings.Contains(rec.Body.String(), indexHTML) {
			t.Errorf("GET %s = %d %q, want 404 without index.html", target, rec.Code, rec.Body)
		}
	}
}

func TestIndexHTMLRedirectsToRoot(t *testing.T) {
	rec := serve(localHandler(t, built), http.MethodGet, "/index.html")

	if location := rec.Result().Header.Get("Location"); rec.Code != http.StatusMovedPermanently || location != "./" {
		t.Errorf("GET /index.html = %d Location %q, want 301 to ./", rec.Code, location)
	}
}

func TestHeadHasHeadersButNoBody(t *testing.T) {
	h := localHandler(t, built)
	for _, target := range []string{"/", "/acme/projects", "/assets/entry.client-a1.js"} {
		rec := serve(h, http.MethodHead, target)
		length := rec.Result().Header.Get("Content-Length")
		if rec.Code != http.StatusOK || rec.Body.Len() != 0 || length == "" {
			t.Errorf("HEAD %s = %d, body %d bytes, Content-Length %q; want 200, no body, a length",
				target, rec.Code, rec.Body.Len(), length)
		}
	}
}

func TestOnlyGetAndHeadAreAllowed(t *testing.T) {
	for _, files := range []fs.FS{built, fstest.MapFS{}} {
		h := localHandler(t, files)
		for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodOptions} {
			rec := serve(h, method, "/assets/entry.client-a1.js")
			if allow := rec.Result().Header.Get("Allow"); rec.Code != http.StatusMethodNotAllowed || allow != "GET, HEAD" {
				t.Errorf("%s = %d Allow %q, want 405 Allow \"GET, HEAD\"", method, rec.Code, allow)
			}
		}
	}
}

// Without index.html (dist/ holds only .gitkeep) every page explains how to
// get the frontend.
func TestUnbuiltFrontendExplainsItself(t *testing.T) {
	h := localHandler(t, fstest.MapFS{".gitkeep": {}})
	for _, target := range []string{"/", "/acme/projects", "/assets/entry.client-a1.js"} {
		wantResponse(t, serve(h, http.MethodGet, target), target, http.StatusNotFound, "text/plain; charset=utf-8", "no-cache", notBuiltMessage+"\n")
	}
}

func localHandler(t *testing.T, files fs.FS) http.Handler {
	t.Helper()
	h, err := Handler(files, Options{})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func TestOAuthPagesArePrivate(t *testing.T) {
	h, err := Handler(built, Options{})
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/settings/connections", "/settings/connections/authorize", "/settings/connections/"} {
		rec := serve(h, http.MethodGet, path)
		head := rec.Result().Header
		if head.Get("Referrer-Policy") != "no-referrer" || head.Get("Cache-Control") != "no-store" || head.Get("ETag") != "" || !strings.Contains(head.Get("Content-Security-Policy"), "frame-ancestors 'none'") {
			t.Errorf("unsafe page: %s", path)
		}
	}
}
