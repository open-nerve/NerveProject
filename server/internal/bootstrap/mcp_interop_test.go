package bootstrap

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

// Construct both requests without the server decoder, catalogue types or SDK.
// Account and project roles are issued by the ordinary consent test fixture.
func listingFrame(t *testing.T, h http.Handler, token, version, cursor string) *httptest.ResponseRecorder {
	t.Helper()
	params := map[string]any{}
	if cursor != "" {
		params["cursor"] = cursor
	}
	header := ""
	if version == "2026-07-28" {
		header = "tools/list"
		params["_meta"] = map[string]any{"io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": map[string]any{}}
	}
	body, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 17, "method": "tools/list", "params": params})
	if err != nil {
		t.Fatal(err)
	}
	return mcpPost(t, h, string(body), version, header, "", "Authorization", "Bearer "+token)
}

func TestMCPInterop(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	grant := e.delegateIssues(t, "alice", nil)
	other := e.readToken(t, e.world.ids["alice"], e.world.acme, e.world.web)
	var previous []any
	for _, version := range []string{"2025-11-25", "2026-07-28"} {
		// mcpToolRequest performs the older initialize/initialized handshake.
		if version == "2026-07-28" {
			r := mcpPost(t, e.router, `{"jsonrpc":"2.0","id":3,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}`, version, "server/discover", "", "Authorization", "Bearer "+grant.token)
			if !reflect.DeepEqual(mcpResult(t, r, 200, 0).Result["supportedVersions"], []any{version, "2025-11-25"}) {
				t.Fatal("version negotiation")
			}
		}
		if data, _, failed := mcpToolHTTP(t, e.router, grant.token, version, "get_context", nil); failed || data["status"] != "ok" {
			t.Fatal("initial read")
		}
		var all []any
		seen := map[string]bool{}
		cursor := ""
		for page := 1; ; page++ {
			if page > 4 {
				t.Fatal("unbounded listing")
			}
			r := mcpResult(t, listingFrame(t, e.router, grant.token, version, cursor), 200, 0)
			batch, ok := r.Result["tools"].([]any)
			if string(r.ID) != "17" || !ok || len(batch) == 0 || len(batch) > 12 {
				t.Fatal("invalid tools page")
			}
			if (version == "2026-07-28") != (r.Result["cacheScope"] == "private" && r.Result["ttlMs"] == float64(0)) {
				t.Fatal("invalid cache policy")
			}
			for _, item := range batch {
				tool := item.(map[string]any)
				name, _ := tool["name"].(string)
				if name == "" || seen[name] || tool["inputSchema"] == nil || tool["outputSchema"] == nil {
					t.Fatal("incomplete or repeated tool")
				}
				seen[name] = true
			}
			all = append(all, batch...)
			cursor, _ = r.Result["nextCursor"].(string)
			if cursor == "" {
				break
			}
			if page == 1 {
				mcpResult(t, listingFrame(t, e.router, other, version, cursor), 400, -32602)
				mcpResult(t, listingFrame(t, e.router, grant.token, version, cursor+"!"), 400, -32602)
			}
		}
		if len(all) != 43 || previous != nil && !reflect.DeepEqual(all, previous) {
			t.Fatalf("directory disagrees in %s (%d cards)", version, len(all))
		}
		previous = all
		hidden := mcpResult(t, mcpToolRequest(t, e.router, other, version, "manage_workspace", nil), 400, -32602)
		unknown := mcpResult(t, mcpToolRequest(t, e.router, other, version, "unlisted", nil), 400, -32602)
		if !reflect.DeepEqual(hidden, unknown) {
			t.Fatal("tool disclosure")
		}
		if data, _, failed := mcpToolHTTP(t, e.router, other, version, "get_issue", map[string]any{"issue": "WEB-99999"}); !failed || data["written"] != false {
			t.Fatal("missing item was not a business refusal")
		}
		e.restart(t)
		// restart installs the OAuth-only P2 fixture. Reconnect the production
		// target reader exactly as targetToken did before issuing this grant.
		if fixture, ok := e.service.Targets.(exchangeTargets); ok {
			e.service.Targets = fixture.ConsentTargets
		}
		if _, _, failed := mcpToolHTTP(t, e.router, grant.token, version, "get_context", nil); failed {
			t.Fatal("authorized read after restart")
		}
		for _, invalid := range []string{e.world.tokens["alice"], "not-a-grant"} {
			r := listingFrame(t, e.router, invalid, version, "")
			if r.Code != 401 || !strings.HasPrefix(r.Header().Get("WWW-Authenticate"), "Bearer ") {
				t.Fatal("missing challenge")
			}
		}
	}
}
