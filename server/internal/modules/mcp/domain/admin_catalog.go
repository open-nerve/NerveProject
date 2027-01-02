package domain

import (
	"slices"
	"strings"
)

// Keep the planning inventory immutable. A bootstrap grant may only use
// A.create_workspace and the receipts needed to finish its one approved plan.
func AdminCatalog() Catalog {
	out := PersonalCatalog()
	for _, tool := range Inventory() {
		var add []Branch
		for _, b := range tool.Branches {
			if tool.Phase != 6 && b.Right != "J.directory" && b.Right != "M.directory" {
				continue
			}
			b.Released = true
			if b.Confirmation != Read {
				b.Requires = append(b.Requires, "C.receipt", "C.receipt:operation_ref", "C.resume", "C.resume:operation_ref")
			}
			for _, effect := range b.Effects {
				if strings.HasPrefix(effect, "X.") && effect != "X.file" {
					b.Requires = append(b.Requires, effect)
				}
			}
			b.projectAdminFields()
			switch b.Right {
			case "M.set_role", "M.add", "M.invite_role", "M.invite":
				constrain(b.Input, "role", "member", "admin", "guest")
			case "A.update":
				f := b.Input["changes"].Fields
				delete(f, "slug")
				delete(f, "logo")
				f["timezone"] = Argument{Kind: "string"}
			case "H.update", "H.create":
				f := b.Input["events"]
				f.Options = []string{"project", "issue", "cycle", "module", "issue_comment"}
				f.AllowEmpty = b.Right == "H.update"
				b.Input["events"] = f
			}
			switch b.Right {
			case "M.add":
				b.Requires = append(b.Requires, "M.directory", "M.directory:purpose", "M.directory:query", "M.directory:project")
			case "M.set_role", "M.remove":
				b.Requires = append(b.Requires, "R.member", "R.member:purpose", "R.member:query", "R.member:project")
			case "M.invite_role", "M.revoke_invite":
				b.Requires = append(b.Requires, "M.invites", "M.invites:action")
			case "H.detail", "H.logs", "H.test", "H.rotate", "H.update", "H.delete":
				b.Requires = append(b.Requires, "H.list", "H.list:action")
			}
			add = append(add, b)
		}
		if len(add) == 0 {
			continue
		}
		if idx := slices.IndexFunc(out, func(t Tool) bool { return t.Name == tool.Name }); idx >= 0 {
			out[idx].Branches = append(out[idx].Branches, add...)
		} else {
			tool.Branches = add
			out = append(out, tool)
		}
	}
	slices.SortFunc(out, func(a, b Tool) int { return strings.Compare(a.Name, b.Name) })
	return out
}

// WorkspaceOnly indicates that a project-qualified grant must never
// contribute the branch (including via a union of project directories).
func WorkspaceOnly(right string) bool {
	return strings.HasPrefix(right, "H.") || strings.HasPrefix(right, "A.") || strings.HasPrefix(right, "M.invite") || right == "M.revoke_invite" || right == "J.directory" || right == "J.create"
}

func WorkspaceAction(right string, args map[string]any) bool {
	return WorkspaceOnly(right) || (right == "M.set_role" || right == "M.remove") && args["target"] == "workspace" || right == "R.member" && args["project"] == "workspace"
}
