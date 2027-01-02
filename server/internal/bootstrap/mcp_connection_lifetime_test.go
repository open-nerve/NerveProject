package bootstrap

import (
	"strings"
	"testing"
	"time"
)

func TestMCPContextShowsTemporaryDeadline(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	token := e.readToken(t, w.ids["alice"], w.acme, w.web)
	limit := e.clock.Now().Add(10 * time.Minute).UTC().Format(time.RFC3339)
	e.clock.Advance(9 * time.Minute)
	for _, tc := range []struct{ language, want string }{{"en", "Reauthorize"}, {"zh-CN", "重新授权"}} {
		listSeedSQL(t, w, "UPDATE profiles SET language=$1 WHERE user_id=$2", tc.language, w.ids["alice"])
		out, _, bad := mcpToolHTTP(t, e.router, token, "2025-11-25", "get_context", map[string]any{})
		data, _ := out["data"].(map[string]any)
		summary, _ := out["summary"].(string)
		if bad || data["persistent"] != false || data["access_expires_at"] != limit || data["grant_expires_at"] != limit ||
			!strings.Contains(summary, tc.want) {
			t.Error("context must identify temporary grant before approval is attempted", tc.language)
		}
	}
}

// Run through the production HTTP routes with a fixed clock and no client
// secrets. Compare two independent grants at the identical expiry boundary.
func TestMCPConnectionLifetimeAndRenewal(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	issue := func(persistent bool) exchangeResponse {
		return readExchange(t, e.post("token", e.issue(t, "public", persistent).form(), ""), 200, "")
	}
	short, long := issue(false), issue(true)
	if short.Refresh != "" || long.Refresh == "" || short.Expires != 600 || long.Expires != 600 {
		t.Fatal("wrong consent lifetime")
	}
	probe := func(token string, status int) {
		t.Helper()
		r := mcpPost(t, e.router, `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}`, "2025-11-25", "", "", "Authorization", "Bearer "+token)
		if r.Code != status {
			t.Fatalf("tools/list HTTP %d, expected %d", r.Code, status)
		}
		if status == 401 {
			header := r.Header().Get("WWW-Authenticate")
			if !strings.Contains(header, `error="invalid_token"`) || !strings.Contains(header, "resource_metadata=") || strings.Contains(header, token) || strings.Contains(r.Body.String(), token) {
				t.Error("expected a safe Bearer invalid_token challenge")
			}
		}
	}
	e.clock.Advance(9*time.Minute + 30*time.Second)
	probe(short.Access, 200)
	probe(long.Access, 200)
	next := readExchange(t, e.post("token", refreshForm(long.Refresh), ""), 200, "")
	if next.Refresh == "" || next.Refresh == long.Refresh || next.Scope != long.Scope {
		t.Fatal("refresh did not rotate in original scope")
	}
	e.clock.Advance(30 * time.Second)
	probe(short.Access, 401)
	probe(long.Access, 401)
	probe(next.Access, 200)
	e.restart(t)
	probe(next.Access, 200)
	readExchange(t, e.post("token", refreshForm(long.Refresh), ""), 400, "invalid_grant")
	probe(next.Access, 401)
}
