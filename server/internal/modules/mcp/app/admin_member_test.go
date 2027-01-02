package app

import (
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestMemberInputSeparatesReferencesAndAuthority(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right, q.AllProjects = "manage_members", "M.add", true
	id, p := uuid.NewV7(), q.Projects[0].ID
	rights := domain.Choices{"M.add": true, "M.directory": true, "M.set_role": true, "M.remove": true}
	q.Projects[0].Keys = rights
	q.Args = object{"target": "WEB", "role": "member", "action": "add", "person": q.Ref("add_to_project", p, id)}
	in, a := q.MemberInput()
	if a.Status != "" || in.Person != id || in.Role != shared.RoleMember || in.Project != p || in.RoleChange {
		t.Fatal("new member boundary")
	}
	for _, field := range []string{"role", "action", "person", "target"} {
		rights["M.set_role:"+field] = true
	}
	in, a = q.MemberInput()
	if a.Status != "" || !in.RoleChange {
		t.Fatal("restore boundary")
	}
	delete(rights, "M.directory")
	if _, a = q.MemberInput(); a.Status == "" {
		t.Fatal("no directory")
	}
	rights["M.directory"] = true
	q.AllProjects = false
	if _, a = q.MemberInput(); a.Status == "" {
		t.Fatal("no full coverage")
	}
	q.AllProjects = true
	for _, bad := range []string{id.String(), q.Ref("assign", p, id), q.Ref("existing_member", p, id), q.Ref("add_to_project", uuid.Nil(), id)} {
		q.Args["person"] = bad
		if _, a = q.MemberInput(); a.Status == "" {
			t.Fatal("accepted wrong identity")
		}
	}
	q.Right = "M.remove"
	q.Args = object{"action": "remove", "target": "WEB", "person": q.Ref("existing_member", p, id)}
	if _, a = q.MemberInput(); a.Status != "" {
		t.Fatal("existing membership")
	}
	q.Args["target"] = "workspace"
	q.WorkspaceKeys = domain.Choices{"M.remove": true}
	if _, a = q.MemberInput(); a.Status == "" {
		t.Fatal("borrowed project membership")
	}
	q.Args["person"] = q.Ref("existing_member", uuid.Nil(), id)
	if _, a = q.MemberInput(); a.Status != "" {
		t.Fatal("workspace target")
	}
	q.Tool, q.Right = "manage_invitations", "M.revoke_invite"
	q.WorkspaceKeys = domain.Choices{q.Right: true}
	q.Args = object{"action": "revoke", "invitation_ref": q.Ref("invitation", uuid.Nil(), id)}
	if _, a = q.MemberInput(); a.Status != "" {
		t.Fatal("invitation")
	}
	q.Args["invitation_ref"] = q.Ref("invitation", p, id)
	if _, a = q.MemberInput(); a.Status == "" {
		t.Fatal("project invitation")
	}
	q.Right = "M.invite"
	q.WorkspaceKeys = domain.Choices{q.Right: true}
	q.Args = object{"action": "create", "role": "admin", "addresses": []any{" TEST@EXAMPLE.TEST "}}
	in, a = q.MemberInput()
	if a.Status != "" || len(in.Addresses) != 1 || in.Addresses[0] != "test@example.test" {
		t.Fatal("expected canonical address")
	}
	q.Args["addresses"] = []any{"bad"}
	if _, a = q.MemberInput(); a.Status == "" {
		t.Fatal("bad address")
	}
}
