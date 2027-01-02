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
		{errors.New("private-internal"), 503, false}, {ErrAccessEnded, 401, true}, {ErrAccessChanged, 200, false}, {context.DeadlineExceeded, 504, false},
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
		if test.challenge && !strings.Contains(w.Header().Get("WWW-Authenticate"), `error="invalid_token"`) {
			t.Error("an expired credential must be distinguishable from discovery")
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

func TestMCPInflightBudget(t *testing.T) {
	p := &Protocol{Inflight: make(chan struct{}, 1)}
	first := operation()
	done, entered := make(chan struct{}), make(chan struct{})
	first.Invoke = func(ctx context.Context, _ ToolRequest) (ToolReply, error) {
		close(entered)
		<-ctx.Done()
		return ToolReply{}, ctx.Err()
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	req := legacy(t, ctx, call)
	go func() { defer close(done); p.Serve(httptest.NewRecorder(), req, first) }()
	select {
	case <-entered:
	case <-time.After(5 * time.Second):
		t.Fatal("slot not occupied")
	}
	other := operation()
	w := httptest.NewRecorder()
	report := p.Serve(w, legacy(t, t.Context(), call), other)
	if w.Code != 429 || w.Header().Get("Retry-After") == "" || report.Outcome != "rate_limited" {
		t.Fatal("full budget started more reads")
	}
	ack := httptest.NewRecorder()
	p.Serve(ack, legacy(t, t.Context(), cancelRequest), first)
	if ack.Code != 202 {
		t.Fatal("full budget rejected cancellation")
	}
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("cancelled slot not released")
	}
	again := httptest.NewRecorder()
	p.Serve(again, legacy(t, t.Context(), call), other)
	if again.Code != 200 {
		t.Fatal("cancelled call occupied a slot")
	}
}

func TestPostWriteFailureNeverRecommendsRetry(t *testing.T) {
	s := &Protocol{Version: "test", Origin: "https://nerve.example.com"}
	for _, err := range []error{context.DeadlineExceeded, ErrAccessChanged} {
		a := operation()
		a.Recheck = func(context.Context) error { return err }
		w := httptest.NewRecorder()
		s.Serve(w, legacy(t, t.Context(), strings.Replace(call, "get_context", "continue_operation", 1)), a)
		body := w.Body.String()
		if strings.Contains(body, "private-result") || strings.Contains(body, "narrower") || !strings.Contains(body, "get_operation") {
			t.Errorf("unsafe write recovery: %s", body)
		}
		if err == ErrAccessChanged && (!strings.Contains(body, `"status":"unknown"`) || !strings.Contains(body, `"written":false`) || strings.Contains(body, `"next":"tools/list"`)) {
			t.Error("access change broke the result contract")
		}
	}
}

func TestDiscoveryExplainsSafeUse(t *testing.T) {
	for _, method := range []string{"initialize", "server/discover"} {
		body := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`
		if method == "server/discover" {
			body = `{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"test","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}}}}`
		}
		req := legacy(t, t.Context(), body)
		if method == "server/discover" {
			req.Header.Set("MCP-Protocol-Version", "2026-07-28")
			req.Header.Set("Mcp-Method", method)
		}
		w := httptest.NewRecorder()
		(&Protocol{Version: "test"}).Serve(w, req, operation())
		for _, value := range []string{"instructions", "request_key", "get_operation"} {
			if w.Code != 200 || !strings.Contains(w.Body.String(), value) {
				t.Errorf("%s did not expose safe usage %s (HTTP %d)", method, value, w.Code)
			}
		}
	}
}
