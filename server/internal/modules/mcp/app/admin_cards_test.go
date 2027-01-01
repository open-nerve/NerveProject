package app

import (
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func adminCardQuery(t *testing.T) Query {
	t.Helper()
	q := querySample(t)
	all := domain.AdminCatalog()
	keys := all.Choices()
	q.Catalog = all.Project(keys, false)
	q.AllProjects = true
	q.WorkspaceKeys = maps.Clone(keys)
	q.Projects[0].Keys = maps.Clone(keys)
	return q
}
func adminCards(t *testing.T, q Query) map[string]object {
	t.Helper()
	rows, next, ok := q.Cards("", 100)
	if !ok || next != "" {
		t.Fatal("missing admin directory")
	}
	out := map[string]object{}
	for _, r := range rows {
		out[r["name"].(string)] = r
	}
	return out
}
func TestAdminCardExamplesMatchProjectedTargetAndReferences(t *testing.T) {
	for _, workspace := range []bool{false, true} {
		q := adminCardQuery(t)
		for _, key := range []string{"M.set_role", "M.remove", "R.member"} {
			delete(q.WorkspaceKeys, key)
			if workspace {
				q.WorkspaceKeys[key] = true
				delete(q.Projects[0].Keys, key)
			}
		}
		cards := adminCards(t, q)
		for _, name := range []string{"manage_members", "find_people"} {
			schema := cards[name]["inputSchema"].(object)
			items, _ := schema["examples"].([]object)
			var checked int
			for _, row := range items {
				b, ok := q.Match(name, row)
				if !ok {
					t.Fatal("bad input", name)
				}
				if b.Right != "M.set_role" && b.Right != "M.remove" && b.Right != "R.member" {
					continue
				}
				checked++
				if (row["target"] == "workspace" || row["project"] == "workspace") != workspace {
					t.Error("target scope differs from permission", b.Right)
				}
			}
			if checked == 0 {
				t.Fatal("no membership examples", name)
			}
		}
	}
}
func TestAdminCardExamplesContainRealChangesAndLimits(t *testing.T) {
	q := adminCardQuery(t)
	cards := adminCards(t, q)
	for _, tool := range q.Catalog {
		if tool.Phase != 6 {
			continue
		}
		card := cards[tool.Name]
		schema := card["inputSchema"].(object)
		examples, _ := schema["examples"].([]object)
		seen := map[string]bool{}
		for _, row := range examples {
			b, ok := q.Match(tool.Name, row)
			if !ok {
				t.Fatal("unusable admin example", tool.Name)
			}
			if b.Confirmation != domain.Read && row["preview"] != true {
				t.Error("unsafe example", b.Right)
			}
			seen[b.Right] = true
			if b.Right == "A.create_workspace" && row["organization_size"] == nil {
				t.Error("missing organization size")
			}
		}
		for _, b := range tool.Branches {
			if !seen[b.Right] {
				t.Error("missing example", b.Right)
			}
		}
	}
	input := func(tool, key string) object {
		return cards[tool]["inputSchema"].(object)["properties"].(object)[key].(object)
	}
	if input("start_project", "setup")["properties"].(object)["issues"].(object)["minItems"] != 1 {
		t.Error("one seed issue should be allowed")
	}
	if !strings.Contains(input("manage_webhook", "destination_ref")["description"].(string), "本人") || cards["manage_webhook"]["annotations"].(object)["openWorldHint"] != true {
		t.Error("missing guided external approval")
	}
	if input("manage_invitations", "addresses")["maxItems"] != 20 {
		t.Error("missing batch limit")
	}
	for _, tool := range q.Catalog {
		for _, b := range tool.Branches {
			if b.Right != "J.update_workflow" {
				continue
			}
			for _, field := range []string{"color", "description", "group", "parent"} {
				one := b
				one.Input = maps.Clone(b.Input)
				for _, key := range []string{"color", "description", "group", "parent", "name"} {
					if key != field {
						delete(one.Input, key)
					}
				}
				ex := adminExample(one)
				if ex[field] == nil || !one.ValidInput(ex) {
					t.Error("workflow patch omitted", field)
				}
			}
			b.Input = maps.Clone(b.Input)
			kind := b.Input["kind"]
			kind.Options = []string{"label"}
			b.Input["kind"] = kind
			delete(b.Input, "group")
			delete(b.Input, "description")
			tool.Branches = []domain.Branch{b}
			if strings.Contains(q.Description(tool), "状态需 group") || !slices.Contains(kind.Options, adminExample(b)["kind"].(string)) {
				t.Error("unavailable state input")
			}
		}
	}
}

func TestAdminCardExamplesOnlySuggestGrantedWritesAndScopes(t *testing.T) {
	q := adminCardQuery(t)
	keys := maps.Clone(q.WorkspaceKeys)
	for k := range keys {
		if !strings.HasPrefix(k, "A.create_workspace") && !strings.HasPrefix(k, "C.resume") && !strings.HasPrefix(k, "C.receipt") && !strings.HasPrefix(k, "C.key") {
			delete(keys, k)
		}
	}
	q.Catalog = domain.AdminCatalog().Project(keys, false)
	cards := adminCards(t, q)
	for _, v := range cards["get_operation"]["inputSchema"].(object)["examples"].([]object) {
		if name, ok := v["tool"]; ok && name != "manage_workspace" {
			t.Error("recovery recommends a tool not granted for onboarding")
		}
	}
	q = adminCardQuery(t)
	delete(q.WorkspaceKeys, "R.member")
	cards = adminCards(t, q)
	if strings.Contains(cards["manage_members"]["description"].(string), "target=workspace") {
		t.Error("a missing lookup right still advertises workspace membership changes")
	}
	keys = domain.AdminCatalog().Choices()
	delete(keys, "J.update:changes.lead")
	delete(keys, "J.update:preview")
	delete(keys, "J.update:request_key")
	q.Catalog = domain.AdminCatalog().Project(keys, false)
	for _, tool := range q.Catalog {
		for _, b := range tool.Branches {
			if b.Right != "J.update" {
				continue
			}
			tool.Branches = []domain.Branch{b}
			d := q.Description(tool)
			if strings.Contains(d, "负责人") || strings.Contains(d, "preview") || strings.Contains(d, "request_key") {
				t.Error("unavailable options in update instructions")
			}
		}
	}
}
