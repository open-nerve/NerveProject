package httpserver

import (
	"context"
	"net/http"
	"net/netip"
	"time"
)

// Call is what the platform knows of a request that reached the call log's
// hook (M8 design 3.8; M8 P3a spec §2.6, R1): no body, and no header but the
// user agent and the request id. What is kept of it, and for whom, is the
// audit module's to decide.
type Call struct {
	Method string
	// Pattern is the route's pattern, its method first.
	Pattern string
	// Path is the request's escaped path, without its query (M8 P3a spec R4).
	Path string
	// Status is the access log's: 500 when the handler did not return
	// normally, 200 when nothing was written (M8 P3a spec R3).
	Status int
	// Duration runs from the hook on: the body structure check and the
	// handler, not authentication or the rate limit (M8 P3a spec R3).
	Duration time.Duration
	// ClientIP is RequestMeta's: the zero Addr when the peer's address does
	// not parse.
	ClientIP  netip.Addr
	UserAgent string
	RequestID string
}

// CallRecorder takes every call that reaches the call log's hook (M8 P3a
// spec R1); the audit module implements it. Record runs on the request's
// path once the handler is done, with the context authentication left: it
// must neither block nor panic.
type CallRecorder interface {
	Record(ctx context.Context, c Call)
}

// recordCall is the call log's hook, between the rate limit and the body
// structure check (M8 design 3.8, M2 closeout handoff §1; M8 P3a spec R2):
// a request that ends at authentication or at the platform's rate limit
// never reaches it; the body check's 400 and whatever the handler answers,
// a 401 or a module's 429 among them, do. Every call is handed, whatever its
// method, route or status. Without a CallRecorder it is not there (R10).
func (a *API) recordCall(next http.Handler) http.Handler {
	if a.calls == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		// The access log's recorder: Unwrap keeps http.ResponseController
		// reaching the writer below, and responseStarted meets it first.
		rec := &statusRecorder{ResponseWriter: w}
		completed := false
		// Deferred, and without recover: a panicking handler is handed as a
		// 500 before the recover middleware answers it.
		defer func() {
			meta := RequestMetaFrom(r.Context())
			a.calls.Record(r.Context(), Call{
				Method:    r.Method,
				Pattern:   r.Pattern,
				Path:      r.URL.EscapedPath(),
				Status:    finalStatus(rec.status, completed),
				Duration:  time.Since(start),
				ClientIP:  meta.ClientIP,
				UserAgent: meta.UserAgent,
				RequestID: RequestID(r.Context()),
			})
		}()
		next.ServeHTTP(rec, r)
		completed = true
	})
}
