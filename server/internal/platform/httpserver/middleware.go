package httpserver

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strings"
	"time"
	"uuid"
)

// HeaderRequestID carries the request ID in requests and responses.
const HeaderRequestID = "X-Request-Id"

const maxRequestIDLen = 128

type requestIDKey struct{}

// securityHeaders go on every response (M2 design 8.3): no MIME sniffing, no
// referrer beyond this site, and no framing by any page. The CSP goes on the
// HTML pages only, so webui adds it (M2/P4).
var securityHeaders = [...][2]string{
	{"X-Content-Type-Options", "nosniff"},
	{"Referrer-Policy", "same-origin"},
	{"X-Frame-Options", "DENY"},
}

// apiPrefix is the API's path tree. No cache may store a response in it
// (M2 design 8.3): register, login and refresh answer tokens,
// createApiToken a personal access token, and every answer is the caller's
// own. The web UI's files are outside it and keep the caching webui sets.
const apiPrefix = "/api/"

// middleware wraps h in the platform chain. The order is fixed, outermost
// first: request ID -> recover -> access log -> security headers.
func middleware(h http.Handler, logger *slog.Logger) http.Handler {
	return withRequestID(withRecover(logger, withAccessLog(logger, withSecurityHeaders(h))))
}

// withSecurityHeaders sets the fixed headers before the handler writes.
func withSecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		setFixedHeaders(w.Header(), r)
		next.ServeHTTP(w, r)
	})
}

// setFixedHeaders sets securityHeaders and, on a response under apiPrefix,
// Cache-Control: no-store.
func setFixedHeaders(header http.Header, r *http.Request) {
	for _, h := range securityHeaders {
		header.Set(h[0], h[1])
	}
	if strings.HasPrefix(r.URL.Path, apiPrefix) {
		header.Set("Cache-Control", "no-store")
	}
}

// RequestID returns the ID the request ID middleware assigned to the request,
// for log lines outside this package; "" outside a request.
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

// The protocol endpoints can receive secrets that look like safe request
// IDs. Use a server-generated UUID and never log user-controlled suffixes.
func protectedPath(path string) string {
	for _, root := range []string{"/api/mcp", "/api/oauth", "/api/v0/me/consents", "/api/v0/me/connections", "/api/v0/me/connection-history", "/api/v0/me/approvals"} {
		if path == root || strings.HasPrefix(path, root+"/") {
			return root
		}
	}
	return ""
}

func logPath(path string) string {
	if root := protectedPath(path); root != "" {
		return root
	}
	return path
}

// The ID is also echoed in the response.
func withRequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get(HeaderRequestID)
		if !validRequestID(id) || protectedPath(r.URL.Path) != "" {
			id = uuid.NewV7().String()
		}
		w.Header().Set(HeaderRequestID, id)
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), requestIDKey{}, id)))
	})
}

// validRequestID accepts 1 to 128 characters from [A-Za-z0-9._:-], which
// keeps caller-supplied IDs safe to log.
func validRequestID(id string) bool {
	if id == "" || len(id) > maxRequestIDLen {
		return false
	}
	for _, c := range id {
		switch {
		case 'a' <= c && c <= 'z', 'A' <= c && c <= 'Z', '0' <= c && c <= '9':
		case c == '-', c == '_', c == '.', c == ':':
		default:
			return false
		}
	}
	return true
}

// withRecover turns a panic into a logged 500 problem. Headers the handler set
// are dropped, except the request ID: a Set-Cookie must not leak, and a stale
// Content-Length or Content-Encoding would corrupt the problem body. The
// fixed headers, which the chain set before the handler ran, are set again.
// If the response has already started, the connection is aborted instead so
// the client cannot mistake a truncated body for a complete one.
func withRecover(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rec := &statusRecorder{ResponseWriter: w}
		defer func() {
			v := recover()
			if v == nil {
				return
			}
			if v == http.ErrAbortHandler { //nolint:errorlint // deliberate abort, the value itself: let net/http handle it
				panic(v)
			}
			if protectedPath(r.URL.Path) != "" {
				v = "redacted"
			}
			logger.ErrorContext(r.Context(), "panic serving request",
				slog.String("request_id", RequestID(r.Context())),
				slog.String("method", r.Method),
				slog.String("path", logPath(r.URL.Path)),
				slog.Any("panic", v),
				slog.String("stack", string(debug.Stack())),
			)
			if rec.status != 0 {
				panic(http.ErrAbortHandler)
			}
			header := rec.Header()
			for name := range header {
				if name != HeaderRequestID {
					delete(header, name)
				}
			}
			setFixedHeaders(header, r)
			WriteProblem(rec, Problem{
				Status: http.StatusInternalServerError,
				Code:   CodeInternal,
				Title:  http.StatusText(http.StatusInternalServerError),
			})
		}()
		next.ServeHTTP(rec, r)
	})
}

// withAccessLog logs one line per request: method, path, status, duration
// and request ID. A request whose handler panicked is logged as a 500, the
// answer the recover middleware gives. The health probes log at debug level:
// an orchestrator probes every few seconds (M0-P2 handoff 8).
func withAccessLog(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w}
		completed := false
		defer func() {
			status := finalStatus(rec.status, completed)
			level := slog.LevelInfo
			if r.URL.Path == "/healthz" || r.URL.Path == "/readyz" {
				level = slog.LevelDebug
			}
			logger.LogAttrs(r.Context(), level, "http request",
				slog.String("request_id", RequestID(r.Context())),
				slog.String("method", r.Method),
				slog.String("path", logPath(r.URL.Path)),
				slog.Int("status", status),
				slog.Duration("duration", time.Since(start)),
			)
		}()
		next.ServeHTTP(rec, r)
		completed = true
	})
}

// finalStatus is the status the access log and the call log give a request
// (M8 P3a spec R3): 500 when its handler did not return normally, the
// answer of the recover middleware (or a response cut off), 200 when
// nothing was written, else the status written.
func finalStatus(written int, completed bool) int {
	switch {
	case !completed:
		return http.StatusInternalServerError
	case written == 0:
		return http.StatusOK
	}
	return written
}

// statusRecorder remembers the final status code written through it.
type statusRecorder struct {
	http.ResponseWriter
	status int // 0 until a final (non-1xx) status is written
}

func (s *statusRecorder) WriteHeader(code int) {
	if s.status == 0 && code >= http.StatusOK {
		s.status = code
	}
	s.ResponseWriter.WriteHeader(code)
}

func (s *statusRecorder) Write(b []byte) (int, error) {
	if s.status == 0 {
		s.status = http.StatusOK
	}
	return s.ResponseWriter.Write(b)
}

// FlushError is http.ResponseController's flush: before anything was written it
// sends a 200 and its headers, so from then on the response has started.
func (s *statusRecorder) FlushError() error {
	err := http.NewResponseController(s.ResponseWriter).Flush()
	if s.status == 0 && !errors.Is(err, http.ErrNotSupported) {
		s.status = http.StatusOK
	}
	return err
}

// Unwrap lets http.ResponseController reach the underlying writer.
func (s *statusRecorder) Unwrap() http.ResponseWriter {
	return s.ResponseWriter
}
