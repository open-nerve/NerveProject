package app

import (
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Person is an account only for add. Other member actions require a
// relationship in the specific workspace or project. Purpose is authenticated
// by the reference, not a client-provided type.
type AdminMemberInput struct {
	Project, Person, Invitation uuid.UUID
	Role                        shared.Role
	Addresses                   []string
	RoleChange                  bool
}

func (q Query) MemberInput() (AdminMemberInput, Answer) {
	var in AdminMemberInput
	action, _ := q.Args["action"].(string)
	actionFor := map[string]string{"M.add": "add", "M.set_role": "set_role", "M.remove": "remove", "M.invites": "list", "M.invite": "create", "M.invite_role": "set_role", "M.revoke_invite": "revoke"}
	if action == "" || actionFor[q.Right] != action {
		return in, q.Missing()
	}
	switch q.Right {
	case "M.invite", "M.invite_role", "M.add", "M.set_role":
		role, _ := q.Args["role"].(string)
		in.Role = map[string]shared.Role{"guest": shared.RoleGuest, "member": shared.RoleMember, "admin": shared.RoleAdmin}[role]
		if in.Role == 0 {
			return in, Invalid("invalid_role", q.Text("请指定角色 guest、member 或 admin。", "Choose guest, member or admin."))
		}
	}
	if strings.HasPrefix(q.Right, "M.invite") || q.Right == "M.revoke_invite" {
		if q.Tool != "manage_invitations" || !q.AllProjects || !q.WorkspaceKeys[q.Right] {
			return in, q.Missing()
		}
		switch q.Right {
		case "M.invite":
			addresses, ok := q.Args["addresses"].([]any)
			if !ok || len(addresses) < 1 || len(addresses) > 20 {
				return in, Invalid("invalid_addresses", q.Text("请一次提供 1 到 20 个收件地址。", "Provide 1 to 20 recipients per request."))
			}
			seen := map[string]bool{}
			for _, item := range addresses {
				raw, _ := item.(string)
				email := shared.NormalizeEmail(raw)
				if !shared.ValidEmail(email) || seen[email] {
					return in, Invalid("invalid_addresses", q.Text("请检查收件地址的格式并去重，整批未执行。", "Check address formats and remove duplicates. The batch did not run."))
				}
				seen[email] = true
				in.Addresses = append(in.Addresses, email)
			}
		case "M.invite_role", "M.revoke_invite":
			ref, _ := q.Args["invitation_ref"].(string)
			parent, id, ok := q.Resolve("invitation", ref)
			if !ok || parent != uuid.Nil() || id == uuid.Nil() {
				return in, q.Missing()
			}
			in.Invitation = id
		}
		return in, Answer{}
	}
	if q.Tool != "manage_members" {
		return in, q.Missing()
	}
	target, _ := q.Args["target"].(string)
	purpose := "existing_member"
	if target == "workspace" {
		if q.Right == "M.add" || !q.AllProjects || !q.WorkspaceKeys[q.Right] {
			return in, q.Missing()
		}
	} else {
		p, ok := q.Project(target, q.Right)
		if !ok {
			return in, q.Missing()
		}
		in.Project = p.ID
		if q.Right == "M.add" {
			if !q.AllProjects || !p.Keys["M.directory"] {
				return in, q.Missing()
			}
			in.RoleChange = p.Keys["M.set_role"] && p.Keys["M.set_role:action"] && p.Keys["M.set_role:person"] && p.Keys["M.set_role:target"] && p.Keys["M.set_role:role"]
			purpose = "add_to_project"
		}
	}
	raw, _ := q.Args["person"].(string)
	parent, person, ok := q.Resolve(purpose, raw)
	if !ok || person == uuid.Nil() || parent != in.Project {
		if !strings.HasPrefix(raw, "ref_") && !strings.ContainsAny(raw, "@＠") {
			args := object{"purpose": purpose, "project": target, "query": raw}
			if _, ok := q.Match("find_people", args); ok {
				a := Invalid("member_reference", q.Text("请先核对候选人，再用该用途和目标下的 ref 提交。", "Confirm the candidate first, then submit the ref for that purpose and target."))
				a.Next = &Next{Tool: "find_people", Arguments: args}
				return in, a
			}
		}
		return in, q.Missing()
	}
	in.Person = person
	return in, Answer{}
}

func (q Query) MemberLabel(profile PersonProfile) string {
	label := shortName(personName(profile))
	if label == "" {
		return q.Text("未命名成员", "Unnamed member")
	}
	return label
}
