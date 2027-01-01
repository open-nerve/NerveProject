package domain

import (
	"maps"
	"slices"
	"strings"
	"testing"
)

func TestContractInventory(t *testing.T) {
	c := Inventory()
	if err := c.Validate(); err != nil {
		t.Fatal(err)
	}
	var sections [5]int
	var owners [7]int
	for _, tool := range c {
		sections[tool.Section-'A']++
		owners[tool.Phase]++
		for _, b := range tool.Branches {
			if b.Released {
				t.Fatal("unexpected P1 publication", tool.Name, b.Name)
			}
		}
	}
	if sections != [5]int{6, 11, 9, 9, 8} || owners != [7]int{3: 6, 4: 11, 5: 18, 6: 8} {
		t.Fatal(sections, owners)
	}
	if p := c.Project(c.Choices(), false); len(p) != 0 {
		t.Fatal("plans became live", p)
	}
}

func TestMutationDeniesIncompleteContracts(t *testing.T) {
	for _, tc := range []struct{ name, tool, variant, guard string }{
		{"old role", "manage_members", "add", "restore_role"},
		{"file deletion", "manage_drafts", "delete", "X.file"},
		{"delivery", "manage_webhook", "rotate", "session"},
		{"size", "manage_workspace", "create", "organization_size"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := Inventory()
			b := lookup(t, c, tc.tool, tc.variant)
			b.Effects = slices.DeleteFunc(b.Effects, func(e string) bool { return e == tc.guard })
			delete(b.Input, tc.guard)
			if err := c.Validate(); err == nil || !strings.Contains(err.Error(), tc.tool) {
				t.Fatalf("missing %s: %v", tc.guard, err)
			}
		})
	}
	c := Inventory()
	c[0].Branches = c[0].Branches[:0]
	if err := c.Validate(); err == nil {
		t.Error("lost branches")
	}
}

func lookup(t *testing.T, c Catalog, tool, name string) *Branch {
	t.Helper()
	for _, d := range c {
		if d.Name == tool {
			for i := range d.Branches {
				if d.Branches[i].Name == name {
					return &d.Branches[i]
				}
			}
		}
	}
	t.Fatalf("branch unavailable: %s/%s", tool, name)
	return nil
}
func available() Catalog {
	c := Inventory()
	for _, d := range c {
		for i := range d.Branches {
			d.Branches[i].Released = true
		}
	}
	return c
}
func TestConsentAndResolutionAreSameProjection(t *testing.T) {
	c := available()
	all := c.Choices()
	none := c.Project(nil, false)
	if len(none) > 0 {
		t.Fatal("empty grant leaked", none)
	}
	daily := c.Project(all, true)
	if len(daily) != 12 {
		t.Fatalf("daily: %v", names(daily))
	}
	if len(c.Project(all, false)) != 43 {
		t.Fatal("incomplete")
	}
	// No comment permission. The field is absent and the same input is rejected on replay.
	delete(all, "D.add")
	b := lookup(t, c.Project(all, false), "update_issue", "update")
	if _, ok := b.Input["comment"]; ok || b.Accepts([]string{"issue", "changes", "comment"}) {
		t.Fatal("unauthorized comment")
	}
	if !b.Accepts([]string{"issue", "changes"}) {
		t.Fatal("authorized patch denied")
	}
	if !lookup(t, c, "update_issue", "update").Accepts([]string{"issue", "changes", "comment"}) {
		t.Fatal("cross-grant mutation")
	}
	if len(c.Project(all, true)) != 11 {
		t.Fatal("another comment mutation remained in daily directory")
	}
	all["D.add"] = true
	old := maps.Clone(all)
	delete(old, "W.update:comment")
	if _, ok := lookup(t, c.Project(old, false), "update_issue", "update").Input["comment"]; ok {
		t.Fatal("implicit upgrade")
	}
}
func names(c Catalog) []string {
	var result []string
	for _, d := range c {
		result = append(result, d.Name)
	}
	return result
}
