package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func memberAction(s mcp.NativeStep) shared.Action {
	switch s.Right {
	case "M.invite":
		return "workspace_invitation.create"
	case "M.invite_role":
		return "workspace_invitation.update"
	case "M.revoke_invite":
		return "workspace_invitation.delete"
	case "M.add":
		return "project_member.add"
	case "M.set_role":
		if s.Project == uuid.Nil() {
			return "workspace_member.update"
		}
		return "project_member.update"
	case "M.remove":
		if s.Project == uuid.Nil() {
			return "workspace_member.remove"
		}
		return "project_member.remove"
	}
	return ""
}

func (c composition) inspectMember(ctx context.Context, s mcp.NativeStep, cmd memberCommand, lock bool) (memberFacts, error) {
	var f memberFacts
	a, err := shared.RequireActor(ctx)
	if err != nil || a.GrantID == uuid.Nil() || memberAction(s) == "" {
		return f, shared.ErrNotVisible
	}
	where := shared.Target{WorkspaceID: s.Workspace, ProjectID: s.Project}
	f.Caller, err = c.authorizer.Authorize(ctx, a, memberAction(s), where)
	if err != nil {
		return f, err
	}
	switch s.Right {
	case "M.invite":
		return f, c.workspace.CheckInvitationBatch(ctx, s.Workspace, workspaceProfiles{c.identity.PublicProfiles}, cmd.Addresses, cmd.Role)
	case "M.invite_role", "M.revoke_invite":
		f.Invitation, err = c.workspace.AdminInvitation(ctx, s.Workspace, s.Resource)
		if err == nil && s.Right == "M.invite_role" && f.Invitation.Declined {
			return f, shared.ErrNotVisible
		}
		return f, err
	}
	account := s.Resource
	if s.Right != "M.add" {
		if s.Project == uuid.Nil() {
			account, err = c.workspace.AdminMemberAccount(ctx, s.Workspace, s.Resource)
		} else {
			account, err = c.project.ProjectMemberAccount(ctx, s.Workspace, s.Project, s.Resource)
		}
		if err != nil {
			return f, err
		}
	}
	if account == uuid.Nil() {
		return f, shared.ErrNotVisible
	}
	f.Member, err = c.workspace.AdminMembershipSnapshot(ctx, s.Workspace, account)
	if err != nil {
		return f, err
	}
	names, err := (mcpDirectory{c}).Names(ctx, []uuid.UUID{account})
	if err != nil {
		return f, err
	}
	profile, ok := names[account]
	if !ok {
		return f, shared.ErrNotVisible
	}
	f.Name = (mcp.Query{}).MemberLabel(profile)
	if s.Project != uuid.Nil() {
		return c.inspectProjectMember(ctx, a, s, cmd, f)
	}
	if f.Member.ID != s.Resource || account == a.UserID || s.Right == "M.add" {
		return f, shared.ErrNotVisible
	}
	return c.inspectMemberCascade(ctx, s, cmd, f, lock)
}

func (c composition) inspectProjectMember(ctx context.Context, actor shared.Actor, s mcp.NativeStep, cmd memberCommand, f memberFacts) (memberFacts, error) {
	projectRow, ok, err := c.project.Projects.FindProject(ctx, s.Project)
	if err != nil {
		return f, err
	}
	if !ok || projectRow.Archived || projectRow.WorkspaceID != s.Workspace {
		return f, shared.ErrNotVisible
	}
	f.Project = projectRow.Identifier
	f.Relations, err = c.project.AdminMemberships(ctx, s.Workspace, f.Member.Account, s.Project)
	if err != nil {
		return f, err
	}
	var old project.AdminMembership
	if len(f.Relations) > 1 {
		return f, shared.ErrNotVisible
	}
	if len(f.Relations) == 1 {
		old = f.Relations[0]
	}
	if s.Right == "M.add" {
		if err := old.CheckAdd(f.Member.Account, f.Member.Role, cmd.Role); err != nil {
			return f, err
		}
		if old.ID == uuid.Nil() || old.Role == cmd.Role {
			return f, nil
		}
		if !cmd.RoleChange {
			return f, shared.ErrNotVisible
		}
		grant, err := c.authorizer.Authorize(ctx, actor, "project_member.update", shared.Target{WorkspaceID: s.Workspace, ProjectID: s.Project})
		if err != nil {
			return f, err
		}
		return f, old.CheckRole(grant, actor.UserID, f.Member.Role, cmd.Role)
	}
	if !old.Active || old.ID != s.Resource {
		return f, shared.ErrNotVisible
	}
	if s.Right == "M.remove" {
		return f, old.CheckRemoval(f.Caller, actor.UserID)
	}
	return f, old.CheckRole(f.Caller, actor.UserID, f.Member.Role, cmd.Role)
}

func (c composition) inspectMemberCascade(ctx context.Context, s mcp.NativeStep, cmd memberCommand, f memberFacts, lock bool) (memberFacts, error) {
	end := s.Right == "M.remove"
	if !end && cmd.Role != shared.RoleGuest {
		return f, nil
	}
	var err error
	if end {
		f.Pending, err = c.workspace.PendingMembershipInvite(ctx, s.Workspace, f.Member.Account, workspaceProfiles{c.identity.PublicProfiles}, lock)
		if err != nil {
			return f, err
		}
	}
	if lock {
		if err := c.project.LockMemberCascade(ctx, s.Workspace, f.Member.Account, end); err != nil {
			return f, err
		}
	}
	rows, err := c.project.AdminMemberships(ctx, s.Workspace, f.Member.Account, uuid.Nil())
	if err != nil {
		return f, err
	}
	var projects []uuid.UUID
	for _, row := range rows {
		if end && !row.Active || !end && row.Role == shared.RoleGuest {
			continue
		}
		f.Relations = append(f.Relations, row)
		projects = append(projects, row.Project)
	}
	if end && len(projects) > 0 {
		err = c.project.CheckSoleAdministrator(ctx, projects, f.Member.Account)
	}
	return f, err
}
