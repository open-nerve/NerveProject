package domain

import (
	"encoding/json"
	"maps"
	"os"
	"slices"
	"testing"
)

func TestBranchExamples(t *testing.T) {
	data, err := os.ReadFile("testdata/branches.json")
	if err != nil {
		t.Fatal(err)
	}
	var examples []struct {
		Tool, Right   string
		Input, Reject map[string]any
		Result        struct{ Status string }
	}
	if err := json.Unmarshal(data, &examples); err != nil {
		t.Fatal(err)
	}
	byRight := map[string]Branch{}
	tools := map[string]string{}
	for _, d := range Inventory() {
		for _, b := range d.Branches {
			byRight[b.Right] = b
			tools[b.Right] = d.Name
		}
	}
	for _, ex := range examples {
		b, ok := byRight[ex.Right]
		if !ok || tools[ex.Right] != ex.Tool || !b.ValidInput(ex.Input) || !slices.Contains(b.States(), ex.Result.Status) || b.ResponseLimit() < 4096 {
			t.Errorf("%s: missing or invalid contract %v", ex.Right, ex.Input)
		}
		bad := maps.Clone(ex.Input)
		maps.Copy(bad, ex.Reject)
		if b.ValidInput(bad) {
			t.Errorf("%s: accepted forged caller", ex.Right)
		}
		delete(byRight, ex.Right)
	}
	if len(byRight) != 0 {
		t.Fatal("no example", slices.Sorted(maps.Keys(byRight)))
	}
}

func TestConflictsAndBadShapes(t *testing.T) {
	c := Inventory()
	b := lookup(t, c, "update_issue", "update")
	for _, changes := range []any{
		nil, "high", map[string]any{}, map[string]any{"priority": false}, map[string]any{"priority": "ASAP"},
		map[string]any{"due": "tomorrow", "due_shift_days": float64(1)},
		map[string]any{"assignees_add": []any{}}, map[string]any{"due": "today", "clear": []any{"due"}},
		map[string]any{"assignees_add": []any{"me"}, "assignees_remove": []any{"me"}},
	} {
		if b.ValidInput(map[string]any{"issue": "WEB-42", "changes": changes}) {
			t.Error("invalid patch", changes)
		}
	}
}
