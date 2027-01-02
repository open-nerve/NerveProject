package app

import (
	"encoding/json"
	"maps"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// Compare the compact inputSchemas (including examples) with the P7
// baseline. A page limit is not a reduction in the total directory cost.
func TestCatalogPublicationBudget(t *testing.T) {
	live := domain.Released()
	for _, lang := range []string{"zh-CN", "en"} {
		for _, tc := range []struct {
			daily                             bool
			tools, branches, examples, budget int
		}{{false, 43, 136, 139, 174118}, {true, 12, 23, 23, 30852}} {
			keys := live.Choices()
			q := Query{Language: lang, Catalog: live.Project(keys, tc.daily), AllProjects: true, WorkspaceKeys: keys, Projects: []Project{{Identifier: "WEB", Keys: keys}}}
			cards, next, ok := q.Cards("", 100)
			if !ok || next != "" || len(cards) != tc.tools {
				t.Fatalf("incomplete directory with %d entries", len(cards))
			}
			size, branches, examples := 0, 0, 0
			for i, c := range cards {
				branches += len(q.Catalog[i].Branches)
				schema := c["inputSchema"].(object)
				examples += len(schema["examples"].([]object))
				raw, err := json.Marshal(schema)
				if err != nil {
					t.Fatal(err)
				}
				size += len(raw)
			}
			t.Logf("%s daily=%t tools=%d branches=%d examples=%d bytes=%d", lang, tc.daily, len(cards), branches, examples, size)
			if branches != tc.branches || examples != tc.examples || size > tc.budget {
				t.Errorf("directory changed or exceeds %d bytes", tc.budget)
			}
		}
	}
}

// Generate independent omissions from the full grant. Validate each distinct
// advertised schema including its examples once, across all projections.
func TestCatalogSingleGrantRemoval(t *testing.T) {
	c := domain.Released()
	all := c.Choices()
	seen := map[string]bool{}
	cards, examples, validated := 0, 0, 0
	for _, key := range slices.Sorted(maps.Keys(all)) {
		keys := maps.Clone(all)
		delete(keys, key)
		q := querySample(t)
		q.Catalog = c.Project(keys, false)
		q.WorkspaceKeys = keys
		q.AllProjects = true
		q.Projects[0].Keys = keys
		list, _, ok := q.Cards("", 100)
		if !ok {
			t.Fatal("no catalog", key)
		}
		en := q
		en.Language = "en"
		for i, t1 := range q.Catalog {
			if hasCardHan(en.Description(t1)) {
				t.Fatalf("untranslated description %s %s", key, t1.Name)
			}
			card := list[i]
			schema := card["inputSchema"].(object)
			rows, _ := schema["examples"].([]object)
			cards++
			examples += len(rows)
			if len(rows) < len(t1.Branches) {
				t.Errorf("too few %s %s", key, t1.Name)
			}
			raw, err := json.Marshal(schema)
			if err != nil {
				t.Fatal("marshal")
			}
			if seen[string(raw)] {
				continue
			}
			seen[string(raw)] = true
			for _, args := range rows {
				if err := validateCardSchema(t, schema, args); err != nil {
					t.Errorf("bad sample %s %s: %v", key, t1.Name, err)
				}
				validated++
			}
			// Only the examples and field help may change. Check the English
			// rendering of each distinct projection without another grant.
			en.localizeCard(schema, false)
			translated, err := json.Marshal(schema)
			if err != nil || hasCardHan(string(translated)) {
				t.Fatalf("untranslated schema %s %s", key, t1.Name)
			}
		}
	}
	t.Log("omissions, cards, examples, distinct schemas, validated examples", len(all), cards, examples, len(seen), validated)
	if len(all) == 0 || validated == 0 || cards == 0 {
		t.Fatal("empty projection suite")
	}
}
