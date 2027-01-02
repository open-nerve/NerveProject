package bootstrap

import (
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Project-scoped writes cannot contribute an organization action. Conversely,
// permissions for a new project's approved setup are not general permissions
// on existing projects, even where the scalar fields happen to match.
func workspaceCapabilities(actions []identity.ConsentRight, role shared.Role) []string {
	f := access.Eligibility{Workspace: role, Public: true}
	out := mcp.Choices{}
	for _, t := range (mcp.Contracts{}).Released() {
		for _, b := range t.Branches {
			if !slices.ContainsFunc(actions, func(r identity.ConsentRight) bool { return r.Key == b.Right }) {
				continue
			}
			ok := false
			switch b.Right {
			case "C.context", "C.projects", "C.time", "C.key", "C.receipt", "C.resume", "R.project":
				ok = true
			case "R.member":
				ok = f.Allows("workspace_member.list")
			case "M.set_role", "M.remove":
				ok = f.Allows(b.Native[0])
			case "J.directory":
				ok = f.Allows("project.create") && f.Allows("workspace_member.list")
			case "A.create_workspace":
				continue
			default:
				ok = (mcp.Contracts{}).WorkspaceOnly(b.Right) && len(b.Native) > 0 && f.Allows(b.Native[0])
			}
			if !ok {
				continue
			}
			for k := range (mcp.Catalog{{Branches: []mcp.Branch{b}}}).Choices() {
				if k == b.Right || strings.HasPrefix(k, b.Right+":") || strings.HasPrefix(k, b.Right+"@") {
					out[k] = true
				}
			}
		}
	}
	// A new project has the creator as its first admin. The original actions
	// still require individual consent before they can be embedded in setup.
	if out["J.create"] {
		for _, k := range eligibleKeys(actions, access.Eligibility{Workspace: role, Project: shared.RoleAdmin}, false) {
			root, _, _ := strings.Cut(k, ":")
			root, _, _ = strings.Cut(root, "@")
			switch root {
			case "J.update", "J.create_workflow", "R.issue", "W.create", "W.title", "W.state", "W.priority", "W.assign", "W.labels", "W.description", "W.schedule":
				out[k] = true
			}
		}
	}
	if out["A.delete"] && slices.ContainsFunc(actions, func(r identity.ConsentRight) bool { return r.Key == "F.delete" }) {
		out["F.delete"] = true
	}
	for _, x := range operationEffects {
		if slices.ContainsFunc(actions, func(r identity.ConsentRight) bool { return r.Key == x.key }) && slices.ContainsFunc(x.hosts, func(h string) bool { return out[h] }) {
			out[x.key] = true
		}
	}
	keys := make([]string, 0, len(out))
	for k := range out {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

func projectAdminVisible(b mcp.Branch, f access.Eligibility, archived bool) bool {
	switch b.Right {
	case "J.join":
		return !archived && f.Project == 0 && f.Public && f.Workspace != shared.RoleGuest && f.Allows("project.join")
	case "J.leave":
		return !archived && f.Project != 0 && f.Allows("project.leave")
	case "J.unarchive":
		return archived && f.Allows("project.unarchive")
	case "J.delete":
		return f.Allows("project.delete") && (f.Project != shared.RoleGuest || f.GuestViewAll)
	case "J.archive", "J.update", "J.create_workflow", "J.update_workflow", "J.delete_workflow", "J.default":
		return !archived && (f.Project != shared.RoleGuest || f.GuestViewAll) && f.Allows(b.Native[0])
	case "M.directory", "M.add":
		return !archived && f.Allows("project_member.add") && f.Allows("workspace_member.list")
	case "M.set_role":
		return !archived && f.Allows("project_member.update")
	case "M.remove":
		return !archived && f.Allows("project_member.remove")
	}
	return false
}

func workspaceBranch(w identity.ConsentWorkspace, right string) bool {
	if strings.HasPrefix(right, "C.") {
		return true
	}
	if !w.Complete {
		return false
	}
	return right == "R.member" || right == "M.set_role" || right == "M.remove" || (mcp.Contracts{}).WorkspaceOnly(right)
}

// Choose whole branches from actual projections, then reapply the union
// for discovery only. Bind repeats projection on the exact selected target.
func scopedDirectory(w identity.ConsentWorkspace, live mcp.Catalog) mcp.Catalog {
	allowed, enabled := mcp.Choices{}, mcp.Choices{}
	cascade := w.Complete && !slices.ContainsFunc(w.Projects, func(p identity.ConsentProject) bool {
		return p.OwnOnly || !slices.Contains(p.Rights, "R.issue") || !slices.Contains(p.Rights, "R.issue:issue")
	})
	var files fileScope
	add := func(keys []string, whole bool) {
		local := capabilityKeys(keys)
		if whole {
			// Context is available without a project. Only an actual project
			// grant can contribute target fields, even during workspace setup.
			delete(local, "C.context:project")
			delete(local, "C.context:issue")
			delete(local, "C.time:project")
		}
		for _, t := range live.Project(local, false) {
			for _, b := range t.Branches {
				if whole && !workspaceBranch(w, b.Right) || !whole && (mcp.Contracts{}).WorkspaceOnly(b.Right) {
					continue
				}
				if !w.Complete && (b.Right == "M.add" || b.Right == "M.directory" || b.Right == "J.delete") {
					continue
				}
				if (b.Right == "A.delete" || b.Right == "J.delete") && !cascade {
					continue
				}
				if b.Right == "A.create_workspace" && !w.CreationOnly {
					continue
				}
				files.add(b, local)
				enabled[b.Right] = true
				for k := range (mcp.Catalog{{Branches: []mcp.Branch{b}}}).Choices() {
					allowed[k] = true
				}
			}
		}
	}
	add(w.Rights, true)
	for _, p := range w.Projects {
		add(p.Rights, false)
	}
	if !files.canCopy {
		delete(allowed, "F.copy")
	}
	projectOnly := !w.Complete || slices.ContainsFunc(w.Projects, func(p identity.ConsentProject) bool { return !slices.Contains(p.Rights, "N.view_create") })
	if projectOnly && !allowed["N.view_create:project"] {
		delete(allowed, "N.view_create")
	}
	result := live.Project(allowed, false)
	for i := range result {
		result[i].Branches = slices.DeleteFunc(result[i].Branches, func(b mcp.Branch) bool { return !enabled[b.Right] })
		for _, b := range result[i].Branches {
			files.narrow(b)
		}
		if projectOnly && result[i].Name == "save_view" {
			for _, b := range result[i].Branches {
				if b.Right == "N.view_create" {
					project := b.Input["project"]
					project.Required = true
					b.Input["project"] = project
				}
			}
		}
	}
	result = slices.DeleteFunc(result, func(t mcp.Tool) bool { return len(t.Branches) == 0 })
	// After the first project is created, an initially empty workspace
	// loses complete coverage. Keep the approved plan's continuation, even
	// if there is no ordinary write left. It carries no new project grant.
	if !w.Complete && len(w.Excluded) == 1 && !slices.ContainsFunc(result, func(t mcp.Tool) bool { return t.Name == "continue_operation" }) {
		projected := live.Project(capabilityKeys(w.Rights), false)
		if slices.ContainsFunc(projected, func(t mcp.Tool) bool { return t.Name == "start_project" }) {
			for _, t := range projected {
				if t.Name == "continue_operation" {
					result = append([]mcp.Tool{t}, result...)
					break
				}
			}
		}
	}
	return result
}
