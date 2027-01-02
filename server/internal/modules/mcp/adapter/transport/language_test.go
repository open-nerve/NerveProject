package transport

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"unicode"
)

func TestMCPInstructionsAndErrorsAreRequestScoped(t *testing.T) {
	p := &Protocol{Version: "test"}
	for _, language := range []string{"en", "zh-CN"} {
		t.Run(language, func(t *testing.T) {
			t.Parallel()
			a := operation()
			a.Language = language
			for _, test := range []struct {
				body, edition, marker string
				cause                 error
				status                int
			}{
				{`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`, "2025-11-25", "request_key", nil, 200},
				{`{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"test","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}}}}`, "2026-07-28", "get_operation", nil, 200},
				{call, "2025-11-25", "tools/list", ErrAccessChanged, 200},
				{call, "2025-11-25", "-32603", ErrAccessUnavailable, 503},
				{call, "2025-11-25", "get_operation", context.DeadlineExceeded, 504},
				{call, "2025-11-25", "tools/list", ErrUnknownTool, 400},
			} {
				req := legacy(t, t.Context(), test.body)
				req.Header.Set("MCP-Protocol-Version", test.edition)
				if test.edition == "2026-07-28" {
					req.Header.Set("Mcp-Method", "server/discover")
				}
				req.Header.Set("Accept-Language", map[string]string{"zh-CN": "en", "en": "zh-CN"}[language])
				a.Invoke = func(context.Context, ToolRequest) (ToolReply, error) {
					return ToolReply{Text: "private-result"}, test.cause
				}
				w := httptest.NewRecorder()
				p.Serve(w, req, a)
				body := w.Body.String()
				hasChinese := strings.IndexFunc(body, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0
				if w.Code != test.status || !strings.Contains(body, test.marker) || strings.Contains(body, "private-result") || hasChinese != (language == "zh-CN") {
					t.Errorf("wrong language, unsafe output or unexpected response %d %s", w.Code, body)
				}
			}
		})
	}
}
