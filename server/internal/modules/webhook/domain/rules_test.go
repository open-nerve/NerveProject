package domain

import (
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// The contract names, a line for each kind, the fields the kind's changes
// have, and no other: those its rules give, and for a work item its
// relations', its links' and its attachments', whose events are apart. A
// receiver has no other way to know them.
func TestTheContractNamesTheFieldsOfTheChanges(t *testing.T) {
	lines := map[string][]string{}
	for line := range strings.Lines(apitest.Load(t).Description(t, "WebhookChange", "field")) {
		if kind, fields, ok := strings.Cut(line, ": "); ok {
			lines[kind] = apitest.Words(fields)
		}
	}
	names := map[Kind]string{KindIssue: "- a work item", KindIssueComment: "- a comment", KindCycle: "- a cycle", KindModule: "- a module",
		KindProject: "- a project"}
	for kind, fields := range rules {
		var want []string
		for field, rule := range fields {
			if rule != givesNothing {
				want = append(want, field)
			}
		}
		if kind == KindIssue {
			want = slices.AppendSeq(append(want, "link", "attachment"), maps.Keys(otherEndReads))
		}
		if slices.Sort(want); names[kind] == "" || !slices.Equal(lines[names[kind]], want) {
			t.Errorf("the contract's line %q names %q; a %s's changes have %q", names[kind], lines[names[kind]], kind, want)
		}
	}
}
