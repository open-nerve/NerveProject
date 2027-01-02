package bootstrap

import (
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func TestMCPFileCopyNeedsAReachableDestination(t *testing.T) {
	t.Parallel()
	live := (mcp.Contracts{}).Released()
	project := func(omit ...string) identity.ConsentProject {
		keys := live.Choices()
		for _, k := range omit {
			delete(keys, k)
		}
		var p identity.ConsentProject
		for k := range keys {
			p.Rights = append(p.Rights, k)
		}
		return p
	}
	hasCopy := func(projects ...identity.ConsentProject) bool {
		return scopedDirectory(identity.ConsentWorkspace{Projects: projects}, live).Choices()["F.copy"]
	}
	source := project("W.update", "W.edit_intake", "B.update")
	if hasCopy(source) || hasCopy(source, project("F.copy")) || hasCopy(source, project("R.issue", "B.get")) {
		t.Fatal("offered copy without any destination on this connection")
	}
	if !hasCopy(source, project("R.issue")) || !hasCopy(source, project("B.get")) {
		t.Fatal("lost a valid cross-project copy")
	}
}

func TestMCPFileUploadOptionsNeverBorrowProjectRights(t *testing.T) {
	t.Parallel()
	live := (mcp.Contracts{}).Released()
	var draft, unrelated identity.ConsentProject
	for key := range live.Choices() {
		if key != "R.issue" {
			draft.Rights = append(draft.Rights, key)
		}
		if key != "F.upload" {
			unrelated.Rights = append(unrelated.Rights, key)
		}
	}
	q := mcp.Query{Catalog: scopedDirectory(identity.ConsentWorkspace{Projects: []identity.ConsentProject{draft, unrelated}}, live)}
	for _, tool := range q.Catalog {
		for _, b := range tool.Branches {
			if b.Right == "F.upload" {
				if !slices.Contains(b.Input["parent"].Requires, "B.get") || slices.Contains(b.Input["purpose"].Options, "comment") {
					t.Fatal("an unrelated project restored an unavailable upload purpose")
				}
				return
			}
		}
	}
	t.Fatal("a draft upload remains available")
}
