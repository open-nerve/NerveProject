package bootstrap

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"unicode"
)

func (d delegatedIssues) setLanguage(t *testing.T, language string) {
	t.Helper()
	listSeedSQL(t, d.world, "UPDATE profiles SET language=$1 WHERE user_id=$2", language, d.user)
}

// Neither client headers nor the protocol edition control the account language.
// One bearer token and a previously issued project reference survive the switch.
func TestMCPAccountLanguageAcrossProtocols(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	user := w.ids["alice"]
	token := e.readToken(t, user, w.acme, w.web)
	var oldRef string
	var names []string
	for _, language := range []string{"en", "zh-CN", "en"} {
		listSeedSQL(t, w, "UPDATE profiles SET language=$1 WHERE user_id=$2", language, user)
		wantChinese := language == "zh-CN"
		checkLanguage := func(field string, text string) {
			t.Helper()
			if text == "" || (strings.IndexFunc(text, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0) != wantChinese {
				t.Fatalf("wrong language for %s, expected %s", field, language)
			}
		}
		for _, version := range []string{"2025-11-25", "2026-07-28"} {
			method := ""
			discovery := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","clientInfo":{"name":"fixture","version":"1"},"capabilities":{}}}`
			list := `{"jsonrpc":"2.0","id":2,"method":"tools/list"}`
			if version == "2026-07-28" {
				method = "server/discover"
				discovery = `{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{"name":"fixture","version":"1"}}}}`
				list = strings.Replace(discovery, method, "tools/list", 1)
			}
			post := func(body, method string) map[string]any {
				t.Helper()
				header := "zh-CN"
				if wantChinese {
					header = "en"
				}
				w := mcpPost(t, e.router, body, version, method, "", "Authorization", "Bearer "+token, "Accept-Language", header)
				return mcpResult(t, w, 200, 0).Result
			}
			instructions, _ := post(discovery, method)["instructions"].(string)
			checkLanguage("instructions", instructions)
			if method != "" {
				method = "tools/list"
			}
			tools, _ := post(list, method)["tools"].([]any)
			if len(tools) == 0 {
				t.Fatal("no tools")
			}
			var current []string
			for _, value := range tools {
				row := value.(map[string]any)
				name := row["name"].(string)
				current = append(current, name)
				checkLanguage(name, row["description"].(string))
				if name == "update_issue" {
					t.Fatal("read grant exposed a write")
				}
			}
			if names != nil && !reflect.DeepEqual(names, current) {
				t.Fatal("language or protocol changed the directory")
			}
			names = current
			args := map[string]any{"project": "WEB"}
			if oldRef != "" {
				args["project"] = oldRef
			}
			a, text, bad := mcpToolHTTP(t, e.router, token, version, "get_context", args)
			var decoded map[string]any
			if bad || a["status"] != "ok" || json.Unmarshal([]byte(text), &decoded) != nil || !reflect.DeepEqual(a, decoded) {
				t.Fatal("bad context or reference no longer valid")
			}
			checkLanguage("context", a["summary"].(string))
			rows := a["data"].(map[string]any)["projects"].([]any)
			if len(rows) != 1 || rows[0].(map[string]any)["project"] != "WEB" {
				t.Fatal("project scope changed")
			}
			if oldRef == "" {
				oldRef = rows[0].(map[string]any)["ref"].(string)
			}
			hidden := mcpToolRequest(t, e.router, token, version, "update_issue", map[string]any{"issue": "PRIVATE"})
			mcpResult(t, hidden, 400, -32602)
			checkLanguage("unknown tool", hidden.Body.String())
			if strings.Contains(hidden.Body.String(), "PRIVATE") || strings.Contains(hidden.Body.String(), "update_issue") {
				t.Fatal("permission error exposed target or hidden tool")
			}
		}
	}
}
