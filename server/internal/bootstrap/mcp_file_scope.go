package bootstrap

import (
	"slices"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

// Keep file host alternatives that were actually available on one project.
// Combining individual grants first could invent an upload purpose or a list
// parent that no project can use. Bind still checks both ends of every copy.
type fileScope struct {
	listIssue, listDraft     bool
	uploadIssue, uploadDraft bool
	canCopy                  bool
	purposes                 map[string]bool
}

func (s *fileScope) add(b mcp.Branch, local mcp.Choices) {
	switch b.Right {
	case "R.files":
		if parent, ok := b.Input["parent"]; ok {
			s.listIssue = s.listIssue || !slices.Contains(parent.Requires, "B.get")
			s.listDraft = s.listDraft || !slices.Contains(parent.Requires, "R.issue")
		}
	case "F.copy":
		issue, draft := local.WritableFileHosts()
		s.canCopy = s.canCopy || issue || draft
	case "F.upload":
		if s.purposes == nil {
			s.purposes = map[string]bool{}
		}
		for _, purpose := range b.Input["purpose"].Options {
			s.purposes[purpose] = true
		}
		issue, draft := local.WritableFileHosts()
		s.uploadIssue = s.uploadIssue || issue || s.purposes["comment"]
		s.uploadDraft = s.uploadDraft || draft
	}
}

func (s fileScope) narrow(b mcp.Branch) {
	switch b.Right {
	case "R.files":
		if s.listIssue == s.listDraft {
			return
		}
		parent := b.Input["parent"]
		parent.Requires = []string{"R.issue", "R.issue:issue"}
		if s.listDraft {
			parent.Requires = []string{"B.get", "B.get:draft"}
		}
		b.Input["parent"] = parent
	case "F.upload":
		f := b.Input["purpose"]
		f.Options = slices.DeleteFunc(slices.Clone(f.Options), func(p string) bool { return !s.purposes[p] })
		b.Input["purpose"] = f
		if s.uploadDraft != s.uploadIssue {
			parent := b.Input["parent"]
			parent.Requires = []string{"R.issue", "R.issue:issue"}
			if s.uploadDraft {
				parent.Requires = []string{"B.get", "B.get:draft", "B.update", "B.update:draft"}
			}
			b.Input["parent"] = parent
		}
	}
}
