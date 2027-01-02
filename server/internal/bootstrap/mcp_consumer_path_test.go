package bootstrap

import (
	"slices"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

// Use identical fresh fixtures and consent. Only the consumer's menu
// changes. This checks deterministic path costs, not model selection.
func TestMCPConsumerPaths(t *testing.T) {
	t.Parallel()
	for _, version := range []string{"2025-11-25", "2026-07-28"} {
		counts := []int{}
		for _, menu := range []string{"daily", "business", "full"} {
			e := newExchangeRig(t)
			w := e.world
			id := w.newWorkItemIn(t, w.web, `{"name":"Priority example","priority":"none"}`)
			token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
			access, err := e.service.Access(t.Context(), token)
			if err != nil {
				t.Fatal(err)
			}
			projected, err := e.composition.toolQuery(access)
			if err != nil {
				t.Fatal(err)
			}
			switch menu {
			case "daily":
				projected.Catalog = projected.Catalog.Project(projected.Catalog.Choices(), true)
			case "business":
				projected.Catalog = slices.DeleteFunc(slices.Clone(projected.Catalog), func(x mcp.Tool) bool { return !slices.Contains(strings.Fields(collaborationTools), x.Name) })
			}
			tools := consumerDirectory(t, e, token, version, projected.Catalog)
			if len(tools) != len(projected.Catalog) {
				t.Fatal("incomplete menu")
			}
			counts = append(counts, len(tools))
			n := 0
			call := func(name string, args map[string]any, status string, write bool) map[string]any {
				t.Helper()
				schema := tools[name]
				if _, ok := projected.Match(name, args); !ok || schema == nil || schema.Validate(args) != nil {
					t.Fatalf("%s: %s missing or arguments rejected by published schema", menu, name)
				}
				n++
				out, _, bad := mcpToolHTTP(t, e.router, token, version, name, args)
				if bad || out["status"] != status || out["written"] != write {
					t.Fatalf("%s: %s got status=%v code=%v written=%v", menu, name, out["status"], out["code"], out["written"])
				}
				return out
			}
			verify := func(calls int, want string, comments, issues int) {
				t.Helper()
				var priority string
				var actual, total int
				err := w.pool.QueryRow(t.Context(), `SELECT priority,(SELECT count(*) FROM issue_comments WHERE issue_id=i.id),
     (SELECT count(*) FROM issues WHERE project_id=i.project_id) FROM issues i WHERE id=$1`, id).Scan(&priority, &actual, &total)
				if err != nil || n != calls || actual != comments || total != issues || priority != want {
					t.Fatalf("%s: calls=%d priority=%q comments=%d items=%d err=%v", menu, n, priority, actual, total, err)
				}
				n = 0
			}
			read := call("get_issue", map[string]any{"issue": "WEB-1"}, "ok", false)
			if read["data"].(map[string]any)["priority"] != "none" {
				t.Fatal("incorrect initial priority")
			}
			verify(1, "none", 0, 1)
			call("update_issue", map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "high"}, "request_key": "priority"}, "ok", true)
			verify(1, "high", 0, 1)
			call("update_issue", map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "medium"}, "comment": "Updated once", "request_key": "comment"}, "ok", true)
			verify(1, "medium", 1, 1)
			prepared := call("create_issue", map[string]any{"project": "WEB", "title": "One more"}, "prepared", false)
			next := prepared["next"].(map[string]any)
			call(next["tool"].(string), next["arguments"].(map[string]any), "ok", true)
			verify(2, "medium", 1, 2)
			t.Logf("%s %s: %d tools, calls 1/1/1/2", version, menu, len(tools))
		}
		if !slices.Equal(counts, []int{12, 26, 43}) {
			t.Fatal("directory filters ineffective", counts)
		}
	}
}

func consumerDirectory(t *testing.T, e *exchangeRig, token, version string, menu mcp.Catalog) map[string]*jsonschema.Schema {
	t.Helper()
	catalog := mcp.Contracts{}.Released()
	tools := map[string]*jsonschema.Schema{}
	cursor := ""
	for pages := 0; ; pages++ {
		if pages >= len(catalog) {
			t.Fatal("unbounded directory")
		}
		result := mcpResult(t, listingFrame(t, e.router, token, version, cursor), 200, 0).Result
		for _, item := range result["tools"].([]any) {
			card := item.(map[string]any)
			name := card["name"].(string)
			if !slices.ContainsFunc(menu, func(x mcp.Tool) bool { return x.Name == name }) {
				continue
			}
			const uri = "https://schema.invalid/input"
			compiler := jsonschema.NewCompiler()
			if err := compiler.AddResource(uri, card["inputSchema"]); err != nil {
				t.Fatal(err)
			}
			schema, err := compiler.Compile(uri)
			if err != nil {
				t.Fatal(err)
			}
			tools[name] = schema
		}
		cursor, _ = result["nextCursor"].(string)
		if cursor == "" {
			return tools
		}
	}
}
