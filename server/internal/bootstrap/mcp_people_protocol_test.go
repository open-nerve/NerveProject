package bootstrap

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

// Exercise the actual identity exchange, branch matcher and response budget.
// Evidence contains only public dimensions of synthetic test cases.
func TestMCPPeopleProtocol(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	listSeedSQL(t, w, "UPDATE users SET display_name='小林', first_name=CASE WHEN id=$1 THEN '晓' ELSE '雨' END", w.ids["alice"])
	w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/states", `{"name":"Shipped","color":"#46A758","group":"completed"}`, http.StatusCreated)
	token := e.readToken(t, w.ids["alice"], w.acme, w.web)
	for _, version := range []string{"2026-07-28", "2025-11-25"} {
		call := func(tool string, args map[string]any, wantError bool) map[string]any {
			t.Helper()
			structured, text, isError := mcpToolHTTP(t, e.router, token, version, tool, args)
			var asText map[string]any
			if err := json.Unmarshal([]byte(text), &asText); err != nil || !reflect.DeepEqual(asText, structured) || isError != wantError || len(text) > 4096 || strings.Contains(text, "@") || strings.Contains(text, token) {
				t.Fatalf("%s %s inconsistent text/status (%v) or unsafe projection", version, tool, structured["code"])
			}
			t.Logf("edition=%s tool=%s bytes=%d", version, tool, len(text))
			return structured
		}
		for _, section := range []string{"settings", "states", "labels", "features"} {
			answer := call("get_project", map[string]any{"project": "WEB", "include": section}, false)
			data := answer["data"].(map[string]any)
			switch section {
			case "states":
				if len(data["states"].([]any)) != 6 {
					t.Fatal("wrong state list")
				}
			case "labels":
				if len(data["labels"].([]any)) != 1 {
					t.Fatal("wrong label list")
				}
			case "settings":
				if data["timezone"] == nil || data["labels"] != nil {
					t.Fatal("wrong settings")
				}
			case "features":
				if data["cycles"] == nil {
					t.Fatal("wrong features")
				}
			}
		}
		answer := call("find_people", map[string]any{"project": "WEB", "query": "小林", "purpose": "assign"}, true)
		if answer["code"] != "ambiguous_person" {
			t.Fatal("two matching eligible accounts expected")
		}
		choices := answer["data"].(map[string]any)["candidates"].([]any)
		if len(choices) != 2 {
			t.Fatal("expected two choices")
		}
		for _, choice := range choices {
			next := choice.(map[string]any)["next"].(map[string]any)
			picked := call(next["tool"].(string), next["arguments"].(map[string]any), false)
			if picked["data"].(map[string]any)["total"] != float64(1) {
				t.Fatal("choice selected more than one account")
			}
		}
	}
}
