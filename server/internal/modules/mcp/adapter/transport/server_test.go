package transport

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"
)

const call = `{"jsonrpc":"2.0","id":"request","method":"tools/call","params":{"name":"get_context","arguments":{}}}`
const cancelRequest = `{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":"re\u0071uest","reason":"stop"}}`

func legacy(t *testing.T, ctx context.Context, body string) *http.Request {
	t.Helper()
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, "https://nerve.example.com/api/mcp", strings.NewReader(body))
	req.Header.Set("MCP-Protocol-Version", "2025-11-25")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json,text/event-stream")
	return req
}

func operation() Session {
	return Session{
		GrantID: uuid.NewV7(),
		Invoke: func(context.Context, ToolRequest) (ToolReply, error) {
			return ToolReply{Text: "private-result", Right: "C.context"}, nil
		},
		Recheck: func(context.Context) error { return nil },
	}
}

func TestMCPRecheckInvalidatesPreparedBytes(t *testing.T) {
	s := &Protocol{Version: "test", Origin: "https://nerve.example.com"}
	for _, test := range []struct {
		why       error
		status    int
		challenge bool
	}{
		{errors.New("private-internal"), 401, true}, {ErrAccessChanged, 200, false}, {context.DeadlineExceeded, 504, false},
	} {
		a := operation()
		a.Recheck = func(context.Context) error { return test.why }
		w := httptest.NewRecorder()
		s.Serve(w, legacy(t, t.Context(), call), a)
		if w.Code != test.status || strings.Contains(w.Body.String(), "private-") || (w.Header().Get("WWW-Authenticate") != "") != test.challenge {
			t.Fatalf("authorization failure mapped to HTTP %d", w.Code)
		}
		if test.why == ErrAccessChanged && (!strings.Contains(w.Body.String(), `"isError":true`) || !strings.Contains(w.Body.String(), "tools/list")) {
			t.Fatal("no safe rediscovery hint")
		}
	}
}

func TestMCPRequestCancellation(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		s := &Protocol{Version: "test", Origin: "https://nerve.example.com"}
		a := operation()
		reqCtx, cancel := context.WithCancel(t.Context())
		entered, done := make(chan struct{}), make(chan struct{})
		a.Invoke = func(ctx context.Context, _ ToolRequest) (ToolReply, error) {
			close(entered)
			<-ctx.Done()
			return ToolReply{Text: "private-result"}, nil
		}
		w := httptest.NewRecorder()
		req := legacy(t, reqCtx, call)
		go func() { s.Serve(w, req, a); close(done) }()
		select {
		case <-entered:
		case <-time.After(5 * time.Second):
			cancel()
			t.Fatal("no active invocation")
		}
		if !disconnect {
			other := operation()
			for _, session := range []Session{other, a} {
				ack := httptest.NewRecorder()
				s.Serve(ack, legacy(t, t.Context(), cancelRequest), session)
				if ack.Code != 202 || ack.Body.Len() != 0 {
					cancel()
					t.Fatal("cancellation acknowledgement")
				}
				if session.GrantID != a.GrantID {
					select {
					case <-done:
						cancel()
						t.Fatal("another grant cancelled the operation")
					default:
					}
				}
			}
		} else {
			cancel()
		}
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			cancel()
			t.Fatal("invocation was not released")
		}
		cancel()
		if w.Body.Len() != 0 {
			t.Fatal("private result released after cancellation")
		}
		retry := operation()
		retry.GrantID = a.GrantID
		again := httptest.NewRecorder()
		s.Serve(again, legacy(t, t.Context(), call), retry)
		if again.Code != 200 || !strings.Contains(again.Body.String(), "private-result") {
			t.Fatal("completed request id not released")
		}
	}
}
