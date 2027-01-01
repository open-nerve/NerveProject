package bootstrap

import (
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func capabilityKeys(rights []string) mcp.Choices {
	keys := mcp.Choices{}
	for _, k := range rights {
		keys[k] = true
	}
	return keys
}

func directoryFor(w identity.ConsentWorkspace) mcp.Catalog {
	live := (mcp.Contracts{}).Released()
	allowed := live.Project(capabilityKeys(w.Rights), false).Choices()
	for _, p := range w.Projects {
		for k := range live.Project(capabilityKeys(p.Rights), false).Choices() {
			allowed[k] = true
		}
	}
	return live.Project(allowed, false)
}

func (consentTargets) EffectiveTools(w identity.ConsentWorkspace) []identity.ConnectionTool {
	var out []identity.ConnectionTool
	catalog := directoryFor(w)
	q := mcp.Query{Catalog: catalog}
	for _, tool := range catalog {
		d := identity.ConnectionTool{Name: tool.Name, Description: q.Description(tool)}
		for _, b := range tool.Branches {
			d.Actions = append(d.Actions, b.Name)
		}
		out = append(out, d)
	}
	return out
}

// Compute branch and field ceilings from the live contract, never from the
// name of the role or a client's list of claimed inputs.
func eligibleKeys(allowed []identity.ConsentRight, facts access.Eligibility, archived bool) []string {
	var keys []string
	for _, tool := range (mcp.Contracts{}).Released() {
		for _, b := range tool.Branches {
			if !slices.ContainsFunc(allowed, func(r identity.ConsentRight) bool { return r.Key == b.Right }) {
				continue
			}
			if !branchVisible(b, facts, archived) {
				continue
			}
			for k := range (mcp.Catalog{{Branches: []mcp.Branch{b}}}).Choices() {
				if strings.HasSuffix(k, ".archived") && !facts.Allows("issue.archive") {
					continue
				}
				if k == "C.context:issue" && !facts.Allows("issue.read") {
					continue
				}
				keys = append(keys, k)
			}
		}
	}
	slices.Sort(keys)
	return keys
}

func branchVisible(b mcp.Branch, f access.Eligibility, archived bool) bool {
	switch b.Right {
	case "C.context", "C.time", "C.projects", "R.project":
		return f.Allows("project.read")
	case "R.features":
		return f.Project != 0 && f.Allows("project.read")
	case "R.assign", "R.mention", "R.member", "R.states", "R.labels":
		return f.Allows(b.Native[0])
	case "R.profile":
		return f.Allows("member_issue.list") && f.Allows("issue.read")
	case "R.versions":
		return f.Allows("issue.read") && f.Allows("issue_description_version.read")
	case "R.issue", "R.search", "R.list", "R.mine", "R.overdue", "R.blocked":
		return f.Allows("issue.read")
	default:
		return false
	}
}
