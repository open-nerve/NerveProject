package httpserver

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"sync"
	"testing"
	"time"
)

// handedCall is a call the hook handed over, with its context.
type handedCall struct {
	Call
	ctx context.Context
}

// fakeCalls is a CallRecorder that keeps every call handed to it.
type fakeCalls struct {
	mu    sync.Mutex
	calls []handedCall
}

func (f *fakeCalls) Record(ctx context.Context, c Call) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, handedCall{c, ctx})
}

// handed returns the calls handed with the request id id: a request is
// looked for by its own id, never by its status (re-109 I3).
func (f *fakeCalls) handed(id string) []handedCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	var got []handedCall
	for _, c := range f.calls {
		if c.RequestID == id {
			got = append(got, c)
		}
	}
	return got
}

// callsConfig is testAPIConfig with calls as its CallRecorder.
func callsConfig(calls CallRecorder) APIConfig {
	cfg := testAPIConfig(&fakeAuth{}, slog.New(slog.DiscardHandler))
	cfg.Calls = calls
	return cfg
}

// platform wraps a router in the platform chain, which keeps the caller's
// X-Request-Id and recovers a panic (re-109 m11 ②).
func platform(router *Router) http.Handler {
	return middleware(router, slog.New(slog.DiscardHandler))
}

// own serves h at pattern behind api's middlewares, applied the way the
// generated code does, inside the platform chain: for the cells that need
// a handler of their own (re-109 m11 ②).
func own(api *API, pattern string, h http.HandlerFunc) http.Handler {
	var handler http.Handler = h
	for _, m := range api.Middlewares(thingBody()) {
		handler = m(handler)
	}
	router := NewRouter(slog.New(slog.DiscardHandler))
	router.Handle(pattern, handler)
	return platform(router)
}

// withID gives r the request id id, a safe token the platform keeps.
func withID(r *http.Request, id string) *http.Request {
	r.Header.Set(HeaderRequestID, id)
	return r
}

// The hook sits between the rate limit and the body structure check (M8 P3a
// spec R2, M2 closeout handoff §1): a request that ends at authentication
// (no token, the failure gate) or at the platform's rate limit is not
// handed, the body check's 400 is. Each request is looked for by its own
// request id; a public call after it, which is handed, shows the recorder
// was listening.
func TestTheCallLogSeesWhatPassesTheRateLimit(t *testing.T) {
	tests := []struct {
		name, token, body string
		edit              func(*APIConfig)
		status            int
		handed            bool
	}{
		{"no token: 401 at authentication", "", `{"name":"a"}`, func(*APIConfig) {}, 401, false},
		{"failure gate: 429 at authentication", "tok", `{"name":"a"}`, func(c *APIConfig) { c.AuthFailure = newFakeLimiter(0) }, 429, false},
		{"rate limit: 429", "tok", `{"name":"a"}`, func(c *APIConfig) { c.Authenticated = newFakeLimiter(0) }, 429, false},
		{"body structure: 400", "tok", `{"extra":1}`, func(*APIConfig) {}, 400, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			calls := &fakeCalls{}
			cfg := callsConfig(calls)
			tt.edit(&cfg)
			router, _ := mount(t, buildAPI(t, cfg), slog.New(slog.DiscardHandler))
			h := platform(router)

			rec := serve(h, withID(post("/api/v0/things", tt.token, tt.body), "req-under-test"))
			marker := serve(h, withID(post("/api/v0/open", "", `{"name":"a"}`), "req-marker"))

			if rec.Code != tt.status || marker.Code != http.StatusNoContent || len(calls.handed("req-marker")) != 1 {
				t.Fatalf("responses %d and %d, marker handed %d times; want %d, and the marker's 204 handed once",
					rec.Code, marker.Code, len(calls.handed("req-marker")), tt.status)
			}
			got := calls.handed("req-under-test")
			switch {
			case !tt.handed && len(got) != 0:
				t.Errorf("handed %+v; want nothing, the request ended before the hook", got[0].Call)
			case tt.handed && (len(got) != 1 || got[0].Status != tt.status):
				t.Errorf("handed %d calls %+v; want one, with status %d", len(got), got, tt.status)
			}
		})
	}
}

// A call is handed with what the platform knows of it (M8 P3a spec §2.6,
// R3, R4): the method, the route's pattern, the escaped path without its
// query, the status, the time from the hook on, the client (a trusted
// proxy's X-Forwarded-For), the user agent and the request id; with the
// context authentication left, which carries the caller.
func TestTheCallLogHandsWhatThePlatformKnows(t *testing.T) {
	calls := &fakeCalls{}
	h := own(buildAPI(t, callsConfig(calls)), "POST /api/v0/things/{name}", func(w http.ResponseWriter, _ *http.Request) {
		time.Sleep(20 * time.Millisecond)
		w.WriteHeader(http.StatusCreated)
	})
	req := withID(post("/api/v0/things/a%2Fb?q=secret", "tok", `{"name":"a"}`), "req-201")
	req.RemoteAddr = "[fd00::1]:5555"
	req.Header.Set("X-Forwarded-For", "198.51.100.9")

	rec := serve(h, req)

	got := calls.handed("req-201")
	if rec.Code != http.StatusCreated || len(got) != 1 {
		t.Fatalf("response %d, handed %d calls; want 201 and one call", rec.Code, len(got))
	}
	c, ctx := got[0].Call, got[0].ctx
	took := c.Duration
	c.Duration = 0
	want := Call{Method: "POST", Pattern: "POST /api/v0/things/{name}", Path: "/api/v0/things/a%2Fb", Status: 201,
		ClientIP: netip.MustParseAddr("198.51.100.9"), UserAgent: "agent/1.0", RequestID: "req-201"}
	if c != want {
		t.Errorf("handed %+v,\n want %+v", c, want)
	}
	if took < 20*time.Millisecond {
		t.Errorf("Duration = %v, want at least the handler's 20ms", took)
	}
	if caller := ctx.Value(callerKey{}); caller != "caller-tok" {
		t.Errorf("the context handed carries caller %v, want caller-tok: the context authentication left", caller)
	}
}

// The status follows the access log's rule (M8 P3a spec R3, re-109 o4): 200
// when the handler wrote nothing; 500 when it panicked, as the hook hands
// over before the recover middleware answers 500; 499 when the client went
// away.
func TestTheCallLogStatusFollowsTheAccessLog(t *testing.T) {
	tests := []struct {
		name             string
		handler          func(*API) http.HandlerFunc
		gone             bool // the client went away before the handler answered
		response, status int
	}{
		{"nothing written", func(*API) http.HandlerFunc {
			return func(http.ResponseWriter, *http.Request) {}
		}, false, 200, 200},
		{"panic", func(*API) http.HandlerFunc {
			return func(http.ResponseWriter, *http.Request) { panic("boom") }
		}, false, 500, 500},
		{"client went away", func(api *API) http.HandlerFunc {
			return func(w http.ResponseWriter, r *http.Request) { api.Errors.Write(w, r, context.Canceled) }
		}, true, 499, 499},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			calls := &fakeCalls{}
			api := buildAPI(t, callsConfig(calls))
			req := withID(post("/api/v0/things", "tok", `{"name":"a"}`), "req-status")
			if tt.gone {
				ctx, cancel := context.WithCancel(req.Context())
				cancel()
				req = req.WithContext(ctx)
			}

			rec := serve(own(api, privateRoute, tt.handler(api)), req)

			got := calls.handed("req-status")
			if rec.Code != tt.response || len(got) != 1 || got[0].Status != tt.status {
				t.Errorf("response %d, handed %d calls %+v; want %d and one call with status %d", rec.Code, len(got), got, tt.response, tt.status)
			}
		})
	}
}

// The hook's writer unwraps (M8 P3a spec R3): http.ResponseController
// reaches the connection's writer through it.
func TestTheCallLogLeavesTheResponseControllerWorking(t *testing.T) {
	calls := &fakeCalls{}
	flushed := errors.New("the handler did not run")
	h := own(buildAPI(t, callsConfig(calls)), privateRoute, func(w http.ResponseWriter, _ *http.Request) {
		flushed = http.NewResponseController(w).Flush()
	})

	rec := serve(h, withID(post("/api/v0/things", "tok", `{"name":"a"}`), "req-flush"))

	if handed := len(calls.handed("req-flush")); flushed != nil || !rec.Flushed || handed != 1 {
		t.Errorf("Flush() = %v, flushed %v, handed %d calls; want no error, a flush and one call", flushed, rec.Flushed, handed)
	}
}

// Every call that reaches the hook is handed, a public operation's too:
// what is kept is the module's to decide (M8 P3a spec R1). A public
// operation never looks at the token, so its context carries no caller.
func TestTheCallLogHandsPublicOperationsToo(t *testing.T) {
	calls := &fakeCalls{}
	router, _ := mount(t, buildAPI(t, callsConfig(calls)), slog.New(slog.DiscardHandler))

	rec := serve(platform(router), withID(post("/api/v0/open", "tok", `{"name":"a"}`), "req-public"))

	got := calls.handed("req-public")
	if rec.Code != http.StatusNoContent || len(got) != 1 || got[0].Pattern != publicRoute || got[0].Status != http.StatusNoContent {
		t.Fatalf("response %d, handed %d calls %+v; want 204 and one call of %s", rec.Code, len(got), got, publicRoute)
	}
	if caller := got[0].ctx.Value(callerKey{}); caller != nil {
		t.Errorf("the context handed carries caller %v, want none", caller)
	}
}

// A client whose address does not parse is handed as the zero Addr
// (re-109 o3): the module tells it by IsValid and keeps no address.
func TestTheCallLogHandsAnUnknownClientAsTheZeroAddr(t *testing.T) {
	calls := &fakeCalls{}
	router, _ := mount(t, buildAPI(t, callsConfig(calls)), slog.New(slog.DiscardHandler))
	req := withID(post("/api/v0/things", "tok", `{"name":"a"}`), "req-peer")
	req.RemoteAddr = "@"

	rec := serve(platform(router), req)

	if got := calls.handed("req-peer"); rec.Code != http.StatusNoContent || len(got) != 1 || got[0].ClientIP != (netip.Addr{}) {
		t.Errorf("response %d, handed %d calls %+v; want 204 and one call with the zero Addr", rec.Code, len(got), got)
	}
}

// Without a CallRecorder the hook is not there (M8 P3a spec R10): the
// handler gets the very writer the API's middlewares were given. With one,
// the hook's recorder stands between them.
func TestWithoutACallRecorderTheWriterIsNotWrapped(t *testing.T) {
	tests := []struct {
		name    string
		calls   CallRecorder
		wrapped bool
	}{
		{"without a CallRecorder", nil, false},
		{"with a CallRecorder", &fakeCalls{}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var seen http.ResponseWriter
			var handler http.Handler = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { seen = w })
			for _, m := range buildAPI(t, callsConfig(tt.calls)).Middlewares(thingBody()) {
				handler = m(handler)
			}
			rec := httptest.NewRecorder()

			handler.ServeHTTP(rec, post("/api/v0/things", "tok", `{"name":"a"}`))

			if wrapped := seen != http.ResponseWriter(rec); seen == nil || wrapped != tt.wrapped {
				t.Errorf("the handler got %T, wrapped %v; want wrapped %v", seen, wrapped, tt.wrapped)
			}
		})
	}
}
