package bootstrap

import (
	"reflect"
	"strings"
	"testing"
)

func TestMCPPlanningNamesUseTheProjectReadGrant(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	w.turnCyclesOn(t, w.web)
	w.turnModulesOn(t, w.web)
	issue := w.newWorkItemIn(t, w.web, `{"name":"Task"}`)
	old := w.seedPlanningTarget(t, "cycles", "FormerCycle")
	w.seedMembership(t, "cycle_issues", "cycle_id", issue, old, false)
	oldModule := w.seedPlanningTarget(t, "modules", "FormerModule")
	w.seedMembership(t, "module_issues", "module_id", issue, oldModule, false)
	w.seedPlanningTarget(t, "cycles", "NextCycle")
	w.seedPlanningTarget(t, "cycles", "Release")
	w.seedPlanningTarget(t, "cycles", "RELEASE")
	w.seedPlanningTarget(t, "modules", "NextModule")
	narrow := e.delegateIssues(t, "alice", []string{"R.cycle", "R.module"}, w.web)
	full := e.delegateIssues(t, "alice", nil, w.web)
	call := func(d delegatedIssues, changes planArgs) (map[string]any, string) {
		t.Helper()
		a, text, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", "update_issue", planArgs{"issue": "WEB-1", "changes": changes, "preview": true})
		if a["written"] != false {
			t.Fatal("unexpected write")
		}
		return a, text
	}
	missing, _ := call(narrow, planArgs{"cycle": "Missing"})
	ambiguous, _ := call(narrow, planArgs{"cycle": "Release"})
	if !reflect.DeepEqual(missing, ambiguous) || ambiguous["status"] != "needs_input" || ambiguous["data"] != nil {
		t.Fatal("unauthorized choice or count")
	}
	allowed, _ := call(full, planArgs{"cycle": "Release"})
	rows, _ := allowed["data"].(map[string]any)["candidates"].([]any)
	if len(rows) != 2 {
		t.Fatal("missing readable candidates", allowed["code"])
	}
	for _, d := range []delegatedIssues{narrow, full} {
		for _, tc := range []struct {
			changes planArgs
			names   []string
		}{
			{planArgs{"cycle": "NextCycle"}, []string{"FormerCycle", "NextCycle"}},
			{planArgs{"modules_add": []any{"NextModule"}, "modules_remove": []any{"FormerModule"}}, []string{"FormerModule", "NextModule"}},
		} {
			a, text := call(d, tc.changes)
			if a["status"] != "previewed" {
				t.Fatal("native scheduling no longer available", a["status"], a["code"])
			}
			for _, name := range tc.names {
				if strings.Contains(text, name) != (d.token == full.token) {
					t.Fatalf("incorrect read scope for %s", name)
				}
			}
		}
	}
}
