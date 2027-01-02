package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

const modernCall = `{"jsonrpc":"2.0","id":"result","method":"tools/call","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}},"name":"get_context","arguments":{}}}`
const oldCall = `{"jsonrpc":"2.0","id":"result","method":"tools/call","params":{"name":"get_context","arguments":{}}}`

type mcpEnvelope struct {
	JSONRPC string
	ID      json.RawMessage
	Error   struct {
		Code    int
		Message string
	}
	Result map[string]any
}

func mcpFixture(t *testing.T, invoke func(context.Context, identity.DelegatedAccess, mcp.ToolRequest) (mcp.ToolReply, error), check func(context.Context, identity.DelegatedAccess) error) http.Handler {
	t.Helper()
	cfg := moduleConfig
	cfg.Server.MaxBodyBytes = 2048
	cfg.MCP = config.MCPConfig{PublicURL: testPublicURL, Enabled: true}
	cfg.RateLimit = config.RateLimitConfig{IPv6PrefixLen: 64, Anonymous: roomy, Authenticated: roomy, AuthFailure: roomy}
	c := composition{base: base{cfg: cfg, logger: slog.New(slog.DiscardHandler), limiter: ratelimit.New(time.Now)}}
	r := httpserver.NewRouter(c.logger)
	next := c.protocolHandler(invoke, check)
	var a identity.DelegatedAccess
	a.Grant.ID, a.Grant.ConnectionID, a.Grant.UserID = uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	a.Grant.ClientID, a.Grant.Version = "registered", 1
	resource := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fixture" {
			identity.Challenge(w, testPublicURL)
			return
		}
		next(w, r, a)
	})
	mountOAuth(r, c, nil, nil, nil, nil, resource)
	return r
}

func mcpPost(t *testing.T, h http.Handler, body, edition, method, name string, overrides ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, testPublicURL+"/api/mcp", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("Authorization", "Bearer fixture")
	for k, v := range map[string]string{"MCP-Protocol-Version": edition, "Mcp-Method": method, "Mcp-Name": name} {
		if v != "" {
			req.Header.Set(k, v)
		}
	}
	for len(overrides) > 0 {
		req.Header.Set(overrides[0], overrides[1])
		overrides = overrides[2:]
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func mcpResult(t *testing.T, w *httptest.ResponseRecorder, status, code int) mcpEnvelope {
	t.Helper()
	if w.Code != status || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("HTTP status=%d expected=%d or missing cache control", w.Code, status)
	}
	var v mcpEnvelope
	if status == 202 {
		if w.Body.Len() != 0 {
			t.Fatal("notification returned content")
		}
		return v
	}
	if !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") || json.Unmarshal(w.Body.Bytes(), &v) != nil || v.JSONRPC != "2.0" || v.Error.Code != code {
		t.Fatalf("invalid envelope or code=%d expected=%d", v.Error.Code, code)
	}
	return v
}

func TestMCPProtocol(t *testing.T) {
	t.Parallel()
	var calls int
	h := mcpFixture(t, func(_ context.Context, a identity.DelegatedAccess, r mcp.ToolRequest) (mcp.ToolReply, error) {
		if a.Grant.ClientID != "registered" {
			t.Fatal("self-reported client changed authority")
		}
		calls++
		if r.List {
			return mcp.ToolReply{Tools: []map[string]any{{"name": "get_context", "inputSchema": map[string]string{"type": "object"}}}}, nil
		}
		if r.Name != "get_context" || string(r.Arguments) != "{}" {
			t.Fatal("unexpected tool invocation")
		}
		return mcp.ToolReply{Text: "Current context", Structured: map[string]any{"ok": true}, Right: "C.context"}, nil
	}, func(context.Context, identity.DelegatedAccess) error { return nil })
	call := mcpPost(t, h, modernCall, "2026-07-28", "tools/call", "get_context")
	result := mcpResult(t, call, 200, 0)
	if string(result.ID) != `"result"` || result.Result["resultType"] != "complete" || call.Header().Get("MCP-Protocol-Version") != "2026-07-28" {
		t.Fatal("direct method response")
	}
	discover := `{"jsonrpc":"2.0","id":12,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"spoof","version":"42"}}}}`
	info := mcpResult(t, mcpPost(t, h, discover, "2026-07-28", "server/discover", ""), 200, 0)
	if info.Result["cacheScope"] != "private" || info.Result["ttlMs"] != float64(0) || !reflect.DeepEqual(info.Result["supportedVersions"], []any{"2026-07-28", "2025-11-25"}) {
		t.Fatal("discovery")
	}
	init := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","clientInfo":{"name":"spoof","version":"test"},"capabilities":{}}}`
	handshake := mcpResult(t, mcpPost(t, h, init, "", "", ""), 200, 0)
	if handshake.Result["protocolVersion"] != "2025-11-25" || handshake.Result["resultType"] != nil {
		t.Fatal("legacy handshake")
	}
	mcpResult(t, mcpPost(t, h, `{"jsonrpc":"2.0","method":"notifications/initialized"}`, "2025-11-25", "", ""), 202, 0)
	mcpResult(t, mcpPost(t, h, `{"jsonrpc":"2.0","id":2,"method":"ping"}`, "2025-11-25", "", ""), 200, 0)
	old := mcpResult(t, mcpPost(t, h, oldCall, "2025-11-25", "", ""), 200, 0)
	delete(result.Result, "resultType")
	if !reflect.DeepEqual(old.Result, result.Result) {
		t.Fatal("different tool results")
	}
	currentList := strings.Replace(discover, "server/discover", "tools/list", 1)
	list := mcpResult(t, mcpPost(t, h, currentList, "2026-07-28", "tools/list", ""), 200, 0)
	if list.Result["cacheScope"] != "private" || list.Result["ttlMs"] != float64(0) {
		t.Fatal("cacheable list")
	}
	oldList := mcpResult(t, mcpPost(t, h, `{"jsonrpc":"2.0","id":12,"method":"tools/list"}`, "2025-11-25", "", ""), 200, 0)
	if !reflect.DeepEqual(oldList.Result["tools"], list.Result["tools"]) || oldList.Result["cacheScope"] != nil || calls != 4 {
		t.Fatal("directory disagreement")
	}
}

func TestMCPProtocolIsolation(t *testing.T) {
	t.Parallel()
	h := mcpFixture(t, func(_ context.Context, _ identity.DelegatedAccess, r mcp.ToolRequest) (mcp.ToolReply, error) {
		switch r.Name {
		case "strict":
			return mcp.ToolReply{RequiredScopes: []string{"nerve.read", "nerve.collaborate"}}, nil
		case "denied":
			return mcp.ToolReply{Text: "Not found. Check visible items.", IsError: true, Structured: map[string]any{"code": "not_found"}}, nil
		case "broken":
			return mcp.ToolReply{}, errors.New("private-internal")
		default:
			return mcp.ToolReply{}, mcp.ErrUnknownTool
		}
	}, func(context.Context, identity.DelegatedAccess) error { return nil })
	for _, tc := range []struct {
		body, version, method, name string
		status, code                int
	}{
		{modernCall, "2026-07-28", "tools/list", "get_context", 400, -32020},
		{modernCall, "2026-07-28", "tools/call", "other", 400, -32020},
		{modernCall, "2025-11-25", "", "", 400, -32020},
		{modernCall, "", "tools/call", "get_context", 400, -32020},
		{oldCall, "2026-07-28", "tools/call", "get_context", 400, -32602},
		{strings.Replace(modernCall, "2026-07-28", "2099-01-01", 1), "2099-01-01", "tools/call", "get_context", 400, -32022},
		{strings.Replace(oldCall, `"arguments"`, `"arguments":{},"arguments"`, 1), "2025-11-25", "", "", 400, -32600},
		{`{"jsonrpc":"2.0","id":1,"method":"unknown"}`, "2025-11-25", "", "", 404, -32601},
		{strings.Repeat("x", 2050), "2025-11-25", "", "", 413, -32600},
		{"{", "2025-11-25", "", "", 400, -32700},
		{"[]", "2025-11-25", "", "", 400, -32600},
	} {
		mcpResult(t, mcpPost(t, h, tc.body, tc.version, tc.method, tc.name), tc.status, tc.code)
	}
	invoke := func(name string) *httptest.ResponseRecorder {
		return mcpPost(t, h, strings.Replace(oldCall, "get_context", name, 1), "2025-11-25", "", "")
	}
	if !reflect.DeepEqual(mcpResult(t, invoke("hidden"), 400, -32602), mcpResult(t, invoke("unknown"), 400, -32602)) {
		t.Fatal("revealed hidden tool")
	}
	forbidden := invoke("strict")
	if forbidden.Code != 403 || !strings.Contains(forbidden.Header().Get("WWW-Authenticate"), `error="insufficient_scope", scope="nerve.read nerve.collaborate"`) {
		t.Fatal("no aggregate scope challenge")
	}
	denied := invoke("denied")
	if mcpResult(t, denied, 200, 0).Result["isError"] != true || denied.Header().Get("WWW-Authenticate") != "" {
		t.Fatal("object denial caused OAuth elevation")
	}
	broken := invoke("broken")
	mcpResult(t, broken, 500, -32603)
	if strings.Contains(broken.Body.String(), "private-internal") {
		t.Fatal("private error exposed")
	}
	for _, v := range []string{"", "Bearer stale", "Basic unknown"} {
		w := mcpPost(t, h, "{", "", "", "", "Authorization", v)
		if w.Code != 401 || !strings.Contains(w.Header().Get("WWW-Authenticate"), "resource_metadata=") {
			t.Fatal("credentials must be checked before decoding")
		}
	}
	if mcpPost(t, h, oldCall, "2025-11-25", "", "", "Origin", "https://untrusted.example").Code != 403 {
		t.Fatal("untrusted origin")
	}
}

// This independent client emits the two documented POST sequences without
// using the server's decoder, encoder, headers or request types.
func mcpToolRequest(t *testing.T, h http.Handler, token, version, name string, args map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	post := func(body, edition, method, tool string) *httptest.ResponseRecorder {
		return mcpPost(t, h, body, edition, method, tool, "Authorization", "Bearer "+token)
	}
	if args == nil {
		args = map[string]any{}
	}
	params := map[string]any{"name": name, "arguments": args}
	method, tool := "", ""
	switch version {
	case "2025-11-25":
		init := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","clientInfo":{"name":"fixture","version":"1"},"capabilities":{}}}`
		w := post(init, "", "", "")
		if w.Code != 200 {
			return w
		}
		if mcpResult(t, w, 200, 0).Result["protocolVersion"] != version {
			t.Fatal("incompatible initialization")
		}
		ack := post(`{"jsonrpc":"2.0","method":"notifications/initialized"}`, version, "", "")
		if ack.Code != 202 {
			return ack
		}
		mcpResult(t, ack, 202, 0)
	case "2026-07-28":
		params["_meta"] = map[string]any{"io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": map[string]any{}}
		method, tool = "tools/call", name
	default:
		t.Fatal("unsupported test version")
	}
	body, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": params})
	if err != nil {
		t.Fatal("invalid tool fixture")
	}
	return post(string(body), version, method, tool)
}

func mcpToolHTTP(t *testing.T, h http.Handler, token, version, name string, args map[string]any) (map[string]any, string, bool) {
	t.Helper()
	w := mcpToolRequest(t, h, token, version, name, args)
	reply := mcpResult(t, w, 200, 0)
	if string(reply.ID) != "2" || version == "2026-07-28" && reply.Result["resultType"] != "complete" || version == "2025-11-25" && reply.Result["resultType"] != nil {
		t.Fatal("incorrect response id or edition")
	}
	structured, ok := reply.Result["structuredContent"].(map[string]any)
	if !ok {
		t.Fatal("missing structured response")
	}
	content, ok := reply.Result["content"].([]any)
	if !ok || len(content) != 1 {
		t.Fatal("missing tool explanation")
	}
	item, ok := content[0].(map[string]any)
	if !ok || item["type"] != "text" {
		t.Fatal("missing text content")
	}
	text, ok := item["text"].(string)
	if !ok || text == "" {
		t.Fatal("empty text content")
	}
	return structured, text, reply.Result["isError"] == true
}
