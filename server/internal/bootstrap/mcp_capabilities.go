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
				if k != b.Right && !strings.HasPrefix(k, b.Right+":") && !strings.HasPrefix(k, b.Right+"@") {
					continue
				}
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
	for _, x := range operationEffects {
		if !slices.ContainsFunc(allowed, func(r identity.ConsentRight) bool { return r.Key == x.key }) {
			continue
		}
		if slices.ContainsFunc(x.hosts, func(host string) bool { return slices.Contains(keys, host) }) {
			keys = append(keys, x.key)
		}
	}
	slices.Sort(keys)
	return keys
}

func branchVisible(b mcp.Branch, f access.Eligibility, archived bool) bool {
	if archived && b.Confirmation != 0 {
		return false
	}
	switch b.Right {
	case "C.receipt", "C.key", "C.resume", "W.unrelate":
		return f.Allows("issue.read")
	case "W.delete":
		return f.Allows("workspace.update") && f.Allows("issue.delete")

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
		return len(b.Native) > 0 && (strings.HasPrefix(b.Right, "W.") || strings.HasPrefix(b.Right, "D.")) && f.Allows(b.Native[0]) && f.Allows("issue.read")
	}
}

// Each risk and optional effect has an independent choice. Registering a
// host never silently selects its nested operation or an elevated effect.
var operationEffects = []struct {
	key, label, description string
	hosts                   []string
	sensitive               bool
}{
	{"W.assign", "指定或调整负责人", "Select assignees, including automatic subscriptions", []string{"W.create", "W.update"}, false},
	{"W.default", "接受项目默认负责人", "Use the project default assignee and subscribe them", []string{"W.create"}, false},
	{"D.mention", "在评论中提及成员", "Mention eligible project members", []string{"D.add"}, false},
	{"X.description_replace", "覆盖完整描述", "Replace the complete description", []string{"W.update"}, true},
	{"X.assignees_replace", "覆盖全部负责人", "Replace all assignees", []string{"W.update"}, true},
	{"X.labels_replace", "覆盖全部标签", "Replace all labels", []string{"W.update"}, true},
	{"X.modules_replace", "覆盖全部模块", "Replace all modules", []string{"W.update"}, true},
	{"X.comment", "覆盖或删除评论", "Replace or delete a comment", []string{"D.edit", "D.delete"}, true},
	{"X.link", "删除工作项网址", "Remove an issue link", []string{"W.delete_link"}, true},
	{"X.relation", "移除工作项关系", "Remove a relationship", []string{"W.unrelate"}, true},
	{"X.issue", "删除工作项及子树", "Delete an issue and all its descendants", []string{"W.delete"}, true},
	{"F.delete", "连带移除附件", "Remove files with an issue or comment", []string{"W.delete", "D.delete"}, true},
	{"X.file", "批准连带删除文件", "Authorize destructive file effects", []string{"W.delete", "D.delete"}, true},
}

func operationRights() []identity.ConsentRight {
	var out []identity.ConsentRight
	for _, x := range operationEffects {
		out = append(out, identity.ConsentRight{Key: x.key, Label: x.label, Tool: x.hosts[0], Description: x.description, Daily: !x.sensitive, Elevated: x.sensitive, Write: true})
	}
	return out
}
