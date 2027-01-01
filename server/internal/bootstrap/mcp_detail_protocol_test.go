package bootstrap

import (
	"encoding/json"
	"net/http"
	"reflect"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Two snapshots of the same visible world. Exercise the real OAuth
// resource, both MCP editions, context, number and local-link paths.
func TestMCPDetailProtocolTwinIdentifiers(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	dotted := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Dotted", "İ")
	w.makeMember(t, "bob", dotted, shared.RoleMember)
	id := w.newWorkItemIn(t, dotted, `{"name":"Visible"}`)
	for _, body := range []string{`{"comment_html":"<p>older</p>"}`, `{"comment_html":"<p>latest</p>"}`} {
		w.send(t, "alice", http.MethodPost, commentsOf(id), body, 201)
	}
	token := e.readToken(t, w.ids["bob"], w.acme, dotted)
	var miss string
	var selected string
	verify := func(status int) {
		w.send(t, "bob", http.MethodGet, "/api/v0/workspaces/acme/issues/I-1", "", status)
		for _, version := range []string{"2026-07-28", "2025-11-25"} {
			for _, tool := range []string{"get_context", "get_issue"} {
				for _, prefix := range []string{"", testPublicURL + "/acme/browse/"} {
					for _, key := range []string{"I-1", "İ-1"} {
						result, text, bad := mcpToolHTTP(t, e.router, token, version, tool, map[string]any{"issue": prefix + key})
						var decoded map[string]any
						if json.Unmarshal([]byte(text), &decoded) != nil || !reflect.DeepEqual(result, decoded) {
							t.Fatal("structured/text mismatch")
						}
						if key == "I-1" {
							if miss == "" {
								miss = text
							}
							if !bad || result["code"] != "not_found" || text != miss {
								t.Fatal("folded miss changed across path, edition, or hidden project")
							}
							continue
						}
						data, _ := result["data"].(map[string]any)
						if bad || data["key"] != "İ-1" || data["name"] != "Visible" {
							t.Fatal("canonical target not preserved", version, tool)
						}
						if tool == "get_issue" {
							comments, _ := data["comments"].([]any)
							if len(comments) != 2 || comments[0].(map[string]any)["text"] != "latest" {
								t.Fatal("wrong newest discussion")
							}
							selected, _ = data["ref"].(string)
						} else if _, expanded := data["comments"]; expanded {
							t.Fatal("context exposed discussion")
						}
					}
				}
			}
		}
	}
	verify(200)
	hidden := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Hidden","identifier":"I","network":0}`)
	w.newWorkItemIn(t, hidden, `{"name":"outside"}`)
	verify(404)
	other := e.readToken(t, w.ids["bob"], w.acme, dotted)
	args := map[string]any{"issue": selected}
	if _, _, bad := mcpToolHTTP(t, e.router, token, "2026-07-28", "get_issue", args); bad {
		t.Fatal("same-connection reference failed")
	}
	if _, text, bad := mcpToolHTTP(t, e.router, other, "2026-07-28", "get_issue", args); !bad || text != miss {
		t.Fatal("cross-connection reference resolved")
	}
}
