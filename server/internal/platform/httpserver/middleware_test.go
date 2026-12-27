package httpserver

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"uuid"
)

// captureLogs returns a JSON logger and a function that decodes what it wrote.
func captureLogs(t *testing.T) (*slog.Logger, func() []map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug}))
	return logger, func() []map[string]any {
		var entries []map[string]any
		for line := range strings.SplitSeq(strings.TrimSpace(buf.String()), "\n") {
			if line == "" {
				continue
			}
			var entry map[string]any
			if err := json.Unmarshal([]byte(line), &entry); err != nil {
				t.Fatalf("log line %q: %v", line, err)
			}
			entries = append(entries, entry)
		}
		return entries
	}
}

func findLog(entries []map[string]any, msg string) map[string]any {
	for _, e := range entries {
		if e["msg"] == msg {
			return e
		}
	}
	return nil
}

func serve(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func TestRequestIDIsGeneratedWhenMissing(t *testing.T) {
	var seen string
	h := middleware(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		seen = RequestID(r.Context())
	}), slog.New(slog.DiscardHandler))

	rec := serve(h, httptest.NewRequest(http.MethodGet, "/", nil))

	id := rec.Result().Header.Get(HeaderRequestID)
	if _, err := uuid.Parse(id); err != nil {
		t.Fatalf("X-Request-Id = %q, want a UUID: %v", id, err)
	}
	if seen != id {
		t.Errorf("handler saw request ID %q, response has %q", seen, id)
	}
}

func TestRequestIDFromCaller(t *testing.T) {
	tests := []struct {
		name, header string
		kept         bool
	}{
		{"safe token is kept", "req-42_a.b:c", true},
		{"spaces are rejected", "req 42", false},
		{"control characters are rejected", "req\n42", false},
		{"overlong IDs are rejected", strings.Repeat("a", 129), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := middleware(http.NotFoundHandler(), slog.New(slog.DiscardHandler))
			req := httptest.NewRequest(http.MethodGet, "/", nil)
			req.Header.Set(HeaderRequestID, tt.header)

			got := serve(h, req).Result().Header.Get(HeaderRequestID)
			if kept := got == tt.header; kept != tt.kept {
				t.Errorf("X-Request-Id = %q for caller ID %q, kept = %v, want %v", got, tt.header, kept, tt.kept)
			}
		})
	}
}

// Every response carries the security headers (M2 design 8.3), whatever the
// handler answers.
func TestSecurityHeadersOnEveryResponse(t *testing.T) {
	handlers := map[string]http.Handler{
		"200": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) }),
		"404": http.NotFoundHandler(),
		"problem": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			WriteProblem(w, Problem{Status: 400, Code: CodeBadRequest})
		}),
	}
	want := map[string]string{"X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY"}
	for name, h := range handlers {
		rec := serve(middleware(h, slog.New(slog.DiscardHandler)), httptest.NewRequest(http.MethodGet, "/", nil))

		for header, value := range want {
			if got := rec.Result().Header.Get(header); got != value {
				t.Errorf("%s response: %s = %q, want %q", name, header, got, value)
			}
		}
	}
}

// Every response under /api/ carries Cache-Control: no-store (M2 design
// 8.3): an answer, a problem, the platform's /api/ fallback and the 500 of a
// panic. Other responses get no caching from the chain: the web UI sets its
// own.
func TestAPIResponsesAreNotStored(t *testing.T) {
	discard := slog.New(slog.DiscardHandler)
	answer := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("{}")) })
	page := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write([]byte("<!doctype html>"))
	})
	tests := []struct {
		name, path string
		h          http.Handler
		want       string
	}{
		{"an answer", "/api/v0/me", answer, "no-store"},
		{"a problem", "/api/v0/me", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			WriteProblem(w, Problem{Status: http.StatusUnauthorized, Code: CodeUnauthorized})
		}), "no-store"},
		{"the fallback", "/api/v0/nope", NewRouter(discard), "no-store"},
		{"a panic", "/api/v0/me", http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }), "no-store"},
		{"a page", "/settings", page, "no-cache"},
		{"a probe", "/healthz", NewRouter(discard), ""},
		{"a path that only starts like the API", "/apis", answer, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := serve(middleware(tt.h, discard), httptest.NewRequest(http.MethodGet, tt.path, nil))

			if got := rec.Result().Header.Get("Cache-Control"); got != tt.want {
				t.Errorf("%s (GET %s, %d): Cache-Control = %q, want %q", tt.name, tt.path, rec.Code, got, tt.want)
			}
		})
	}
}

func TestPanicBecomes500Problem(t *testing.T) {
	logger, logs := captureLogs(t)
	h := middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	}), logger)
	// A query can hold a secret (an invitation link's token): the panic line
	// names the path alone (M3 design 8.1).
	req := httptest.NewRequest(http.MethodGet, "/explode?token=x", nil)
	req.Header.Set(HeaderRequestID, "req-1")

	rec := serve(h, req)

	if rec.Code != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", rec.Code)
	}
	if ct := rec.Result().Header.Get("Content-Type"); ct != ContentTypeProblem {
		t.Errorf("Content-Type = %q, want %q", ct, ContentTypeProblem)
	}
	want := `{"status":500,"code":"internal_error","title":"Internal Server Error"}` + "\n"
	if rec.Body.String() != want {
		t.Errorf("body = %s, want %s", rec.Body, want)
	}
	entries := logs()
	panicLog := findLog(entries, "panic serving request")
	if panicLog == nil || panicLog["panic"] != "boom" || panicLog["request_id"] != "req-1" || panicLog["stack"] == "" ||
		panicLog["path"] != "/explode" {
		t.Errorf("panic log = %v, want panic, request_id, stack and the path without the query", panicLog)
	}
	access := findLog(entries, "http request")
	if access == nil || access["status"] != float64(500) || access["request_id"] != "req-1" {
		t.Errorf("access log = %v, want status 500 and request_id req-1", access)
	}
}

func TestPanicDiscardsHeadersSetBeforeIt(t *testing.T) {
	// A real server: a stale Content-Length would truncate the problem body.
	srv := httptest.NewServer(middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Set-Cookie", "a=b")
		w.Header().Set("Content-Length", "5")
		panic("boom")
	}), slog.New(slog.DiscardHandler)))
	defer srv.Close()
	req, err := http.NewRequest(http.MethodGet, srv.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set(HeaderRequestID, "req-3")

	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusInternalServerError || resp.Header.Get("Content-Type") != ContentTypeProblem {
		t.Errorf("response = %d %q, want 500 %s", resp.StatusCode, resp.Header.Get("Content-Type"), ContentTypeProblem)
	}
	if cookies := resp.Header.Values("Set-Cookie"); len(cookies) != 0 {
		t.Errorf("Set-Cookie = %q, want none: the handler's headers must not leak", cookies)
	}
	if id := resp.Header.Get(HeaderRequestID); id != "req-3" {
		t.Errorf("X-Request-Id = %q, want req-3", id)
	}
	for _, h := range securityHeaders {
		if got := resp.Header.Get(h[0]); got != h[1] {
			t.Errorf("%s = %q, want %q: the 500 of a panic keeps the security headers", h[0], got, h[1])
		}
	}
	var p Problem
	if err := json.NewDecoder(resp.Body).Decode(&p); err != nil || p.Code != CodeInternal {
		t.Errorf("body = %+v, %v; want the complete internal_error problem", p, err)
	}
}

func TestPanicAfterResponseStartedAbortsConnection(t *testing.T) {
	h := middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("partial"))
		panic("boom")
	}), slog.New(slog.DiscardHandler))

	defer func() {
		if v := recover(); v != http.ErrAbortHandler {
			t.Errorf("recovered %v, want http.ErrAbortHandler", v)
		}
	}()
	serve(h, httptest.NewRequest(http.MethodGet, "/", nil))
	t.Error("ServeHTTP returned normally, want a panic")
}

// A flush before the first byte sends the 200 and its headers: what goes wrong
// after it cannot be answered any more, so the connection is cut.
func TestAFlushStartsTheResponse(t *testing.T) {
	for _, tc := range []struct {
		name  string
		after func(errs APIErrors, w http.ResponseWriter, r *http.Request)
	}{
		{"then a panic", func(APIErrors, http.ResponseWriter, *http.Request) { panic("boom") }},
		{"then an error", func(errs APIErrors, w http.ResponseWriter, r *http.Request) {
			errs.Write(w, r, errors.New("the rows ran out"))
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			logger := slog.New(slog.DiscardHandler)
			errs := NewAPIErrors(logger)
			srv := httptest.NewServer(middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if err := http.NewResponseController(w).Flush(); err != nil {
					t.Error(err)
				}
				tc.after(errs, w, r)
			}), logger))
			t.Cleanup(srv.Close)
			resp, err := srv.Client().Get(srv.URL + "/api/v0/things")
			if err != nil {
				t.Fatal(err)
			}
			body, readErr := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			if resp.StatusCode != http.StatusOK || len(body) != 0 || readErr == nil {
				t.Errorf("response = %d %q, read error %v; want the 200 cut off with nothing after it", resp.StatusCode, body, readErr)
			}
		})
	}
	t.Run("a writer that cannot flush has not started", func(t *testing.T) {
		rec := &statusRecorder{ResponseWriter: opaqueWriter{httptest.NewRecorder()}}
		if err := http.NewResponseController(rec).Flush(); !errors.Is(err, http.ErrNotSupported) || rec.status != 0 {
			t.Errorf("flush = %v, status %d; want it unsupported and nothing sent", err, rec.status)
		}
	})
}

// opaqueWriter hides what its writer can do besides writing.
type opaqueWriter struct{ http.ResponseWriter }

func TestAbortHandlerPanicIsNotRecovered(t *testing.T) {
	logger, logs := captureLogs(t)
	h := middleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic(http.ErrAbortHandler)
	}), logger)

	defer func() {
		if v := recover(); v != http.ErrAbortHandler {
			t.Errorf("recovered %v, want http.ErrAbortHandler", v)
		}
		if findLog(logs(), "panic serving request") != nil {
			t.Error("a deliberate abort was logged as a panic")
		}
	}()
	serve(h, httptest.NewRequest(http.MethodGet, "/", nil))
}

func TestAccessLog(t *testing.T) {
	tests := []struct {
		name    string
		handler http.HandlerFunc
		want    float64
	}{
		{"explicit status", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusCreated) }, 201},
		{"implicit 200", func(http.ResponseWriter, *http.Request) {}, 200},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			logger, logs := captureLogs(t)
			req := httptest.NewRequest(http.MethodPost, "/things?x=1", nil)
			req.Header.Set(HeaderRequestID, "req-2")

			serve(middleware(tt.handler, logger), req)

			entry := findLog(logs(), "http request")
			if entry == nil {
				t.Fatal("no access log entry")
			}
			if entry["method"] != "POST" || entry["path"] != "/things" || entry["status"] != tt.want ||
				entry["request_id"] != "req-2" || entry["duration"] == nil || entry["level"] != "INFO" {
				t.Errorf("access log = %v", entry)
			}
		})
	}
}

// Orchestrators probe every few seconds: the probes' access log lines are
// debug level (M0-P2 handoff 8).
func TestAccessLogOfProbesIsDebug(t *testing.T) {
	for _, path := range []string{"/healthz", "/readyz"} {
		logger, logs := captureLogs(t)

		serve(middleware(http.NotFoundHandler(), logger), httptest.NewRequest(http.MethodGet, path, nil))

		if entry := findLog(logs(), "http request"); entry == nil || entry["level"] != "DEBUG" {
			t.Errorf("GET %s access log = %v, want level DEBUG", path, entry)
		}
	}
}
