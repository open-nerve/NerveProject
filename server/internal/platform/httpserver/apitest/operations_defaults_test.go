package apitest

import (
	"reflect"
	"slices"
	"strings"
	"testing"
)

// Defaults are the defaults the contract documents for an operation's
// parameters, each with where it goes, its name and its value (M8 P3b
// spec §2.8): listIssues documents archived=false, limit=50 and
// sub_issue=true, all three in its query, 50 a number as the contract
// writes it; getIssue documents none.
func TestDefaultsAreTheParametersDocumentedDefaults(t *testing.T) {
	ops := map[string]Operation{}
	for _, op := range Load(t).Operations() {
		ops[op.ID] = op
	}

	got := ops["listIssues"].Defaults()
	slices.SortFunc(got, func(a, b Default) int { return strings.Compare(a.Name, b.Name) })
	want := []Default{{"query", "archived", "false"}, {"query", "limit", float64(50)}, {"query", "sub_issue", "true"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("listIssues' Defaults() = %#v, want %#v", got, want)
	}
	if got := ops["getIssue"].Defaults(); got != nil {
		t.Errorf("getIssue's Defaults() = %#v, want none", got)
	}
}
