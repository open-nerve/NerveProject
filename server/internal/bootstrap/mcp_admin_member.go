package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// These inputs travel only inside the sealed operation. In particular,
// neither the intent nor any address is part of the step receipt.
type memberCommand struct {
	Slug       string
	Role       shared.Role
	RoleChange bool
	Addresses  []string
}

type memberFacts struct {
	Caller        shared.Grant
	Member        workspace.AdminMembership
	Relations     []project.AdminMembership
	Invitation    workspace.AdminInvitation
	Pending       uuid.UUID
	Project, Name string
}

func memberRole(role shared.Role) string {
	return map[shared.Role]string{shared.RoleAdmin: "admin", shared.RoleMember: "member", shared.RoleGuest: "guest"}[role]
}

func memberProblem(q mcp.Query, err error) (mcp.OperationPlan, mcp.Answer, error) {
	var p *shared.Error
	if errors.As(err, &p) {
		switch p.Kind {
		case shared.KindInvalid, shared.KindConflict:
			reason := q.Text("请核对现有角色和目标成员，当前条件不允许这次变更。", "Check the current role and target member. This change is not allowed in the current state.")
			if q.Tool == "manage_invitations" {
				reason = q.Text(
					"请核对收件人是否已加入、已有邀请或已拒绝，整批未执行。",
					"Check whether recipients have already joined or have pending or declined invitations. No invitations were created.",
				)
			}
			return mcp.OperationPlan{}, mcp.Answer{Status: "needs_input", Code: "invalid_change", Summary: reason}, nil
		default:
			return mcp.OperationPlan{}, q.PlanningFailure("missing"), nil
		}
	}
	return mcp.OperationPlan{}, mcp.Answer{}, err
}

func (c composition) prepareMemberAdmin(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	var plan mcp.OperationPlan
	in, problem := q.MemberInput()
	if problem.Status != "" {
		return plan, problem, nil
	}
	ctx = q.PersonalScope(ctx)
	if q.Right == "M.invites" {
		rows, err := c.live.workspace.InvitationDirectory(ctx, q.Workspace, q.Slug)
		if err != nil {
			return memberProblem(q, err)
		}
		items := make([]planArgs, 0, len(rows))
		for _, row := range rows {
			items = append(items, invitationItem(q, row))
		}
		a := q.ChoicePage(items, rows)
		if a.Status == "ok" {
			a.Summary += q.Text(
				"仅列待处理或已拒绝的邀请。请本人在工作区设置核对收件人和邀请链接。",
				" Only pending and declined invitations are shown. Ask the user to check recipients and links in workspace settings.",
			)
		}
		return plan, a, nil
	}
	s := mcp.NativeStep{Area: "admin_member", Workspace: q.Workspace, Project: in.Project, Right: q.Right, Resource: in.Person}
	if in.Invitation != uuid.Nil() {
		s.Resource = in.Invitation
	}
	cmd := memberCommand{Slug: q.Slug, Role: in.Role, RoleChange: in.RoleChange, Addresses: in.Addresses}
	raw, err := json.Marshal(cmd)
	if err != nil {
		return plan, mcp.Answer{}, err
	}
	s.Payload = raw
	f, err := c.inspectMember(ctx, s, cmd, false)
	if err != nil {
		return memberProblem(q, err)
	}
	impact := f.impact(s, cmd)
	if f.Pending != uuid.Nil() && (!q.WorkspaceKeys["M.revoke_invite"] || !q.WorkspaceKeys["M.invites"] || !q.WorkspaceKeys["X.invite"]) {
		return memberProblem(q, shared.ErrNotVisible)
	}
	for _, m := range f.Relations {
		if !slices.ContainsFunc(q.FullProjects(), func(p mcp.Project) bool { return p.ID == m.Project && p.Identifier == m.Identifier }) {
			return memberProblem(q, shared.ErrNotVisible)
		}
	}
	summary, private := f.review(q, s, cmd)
	if s.Right == "M.invite_role" || s.Right == "M.revoke_invite" {
		recipient, err := c.workspace.InvitationRecipient(ctx, q.Workspace, f.Invitation)
		if err != nil {
			return memberProblem(q, err)
		}
		private = summary + q.Text(" 收件人 ", " Recipients ") + recipient
	}
	if len([]rune(private)) > 8000 || len([]rune(summary)) > 8000 {
		return memberProblem(q, shared.ErrNotVisible)
	}
	if !impact.Changed {
		return plan, mcp.Answer{Status: "unchanged", Summary: q.Text("角色已经符合要求，无需修改。", "The role already matches. No change is needed."), Data: planArgs{"affected": 0}}, nil
	}
	step, err := (mcp.Contracts{}).AdminStep(q, s, impact, "", summary)
	if err != nil {
		return memberProblem(q, err)
	}
	step.PrivateSummary = private
	plan = mcp.OperationPlan{Approval: true, HighRisk: true, External: s.Right == "M.invite", Steps: []mcp.PlannedStep{step}}
	return plan, mcp.Answer{}, nil
}

func invitationItem(q mcp.Query, i workspace.AdminInvitation) planArgs {
	status := "pending"
	if i.Declined {
		status = "declined"
	}
	return planArgs{"recipient_hint": i.Hint, "invitation_ref": q.Ref("invitation", uuid.Nil(), i.ID), "role": memberRole(i.Role), "status": status}
}

func (f memberFacts) impact(s mcp.NativeStep, cmd memberCommand) mcp.NativeImpact {
	i := mcp.NativeImpact{Changed: true, Count: 1, Stamp: (mcp.Contracts{}).PlanningStamp([]any{s.Workspace, s.Project, s.Right, s.Resource, cmd, f})}
	if f.Member.Account != uuid.Nil() {
		i.Users = []uuid.UUID{f.Member.Account}
	}
	switch s.Right {
	case "M.invite":
		i.Count = len(cmd.Addresses)
	case "M.invite_role":
		i.Changed = f.Invitation.Role != cmd.Role
	case "M.set_role":
		old := f.Member.Role
		if s.Project != uuid.Nil() {
			old = f.Relations[0].Role
		}
		i.Changed = old != cmd.Role
	}
	if s.Project == uuid.Nil() {
		i.Count += len(f.Relations)
		if f.Pending != uuid.Nil() {
			i.Count++
		}
		for _, m := range f.Relations {
			i.Projects = append(i.Projects, m.Project)
		}
	}
	return i
}

func (f memberFacts) review(q mcp.Query, s mcp.NativeStep, cmd memberCommand) (string, string) {
	switch s.Right {
	case "M.invite":
		summary := fmt.Sprintf(q.Text(
			"在 %s 创建 %d 份 %s 邀请。本人领取链接，不发送邮件。",
			"In %s, create %d invitations for the %s role. The user collects the links. No emails will be sent.",
		), cmd.Slug, len(cmd.Addresses), memberRole(cmd.Role))
		return summary, summary + q.Text(" 收件人 ", " Recipients ") + strings.Join(cmd.Addresses, q.Text("、", ", "))
	case "M.invite_role":
		return fmt.Sprintf(q.Text(
			"更改 %s 的待处理邀请 %s，%s → %s。",
			"In %s, change pending invitation %s from %s to %s.",
		), cmd.Slug, f.Invitation.Hint, memberRole(f.Invitation.Role), memberRole(cmd.Role)), ""
	case "M.revoke_invite":
		state := q.Text("待处理", "pending")
		if f.Invitation.Declined {
			state = q.Text("已拒绝", "declined")
		}
		return fmt.Sprintf(q.Text(
			"撤回 %s 的%s邀请 %s，角色 %s，原链接失效。",
			"In %s, revoke the %s invitation %s for role %s. Its link will stop working.",
		), cmd.Slug, state, f.Invitation.Hint, memberRole(f.Invitation.Role)), ""
	}
	where := q.Text("工作区 ", "Workspace ") + cmd.Slug
	before := memberRole(f.Member.Role)
	if s.Project != uuid.Nil() {
		where = q.Text("项目 ", "Project ") + f.Project
		if len(f.Relations) > 0 {
			before = memberRole(f.Relations[0].Role)
		}
	}
	var action string
	switch s.Right {
	case "M.add":
		action = q.Text("新增成员，角色 ", "Add member with role ") + memberRole(cmd.Role)
		if len(f.Relations) > 0 {
			action = q.Text("恢复已结束的成员关系，", "Restore membership, ") + before + " → " + memberRole(cmd.Role)
		}
	case "M.set_role":
		action = q.Text("变更角色，", "Change role, ") + before + " → " + memberRole(cmd.Role)
	case "M.remove":
		action = q.Text("移除成员，原角色 ", "Remove member with role ") + before + q.Text("。旧授权不能恢复", ". Old grants cannot be restored")
	}
	summary := fmt.Sprintf(q.Text("%s · %q · %s。", "%s · %q · %s."), where, f.Name, action)
	if s.Project == uuid.Nil() && len(f.Relations) > 0 {
		changes := make([]string, 0, len(f.Relations))
		for _, m := range f.Relations {
			activity := q.Text("有效", "active")
			if !m.Active {
				activity = q.Text("已结束", "ended")
			}
			target := "guest"
			if s.Right == "M.remove" {
				target = q.Text("已结束", "ended")
			}
			changes = append(changes, fmt.Sprintf(q.Text("%s（%s）%s → %s", "%s (%s) %s → %s"), m.Identifier, activity, memberRole(m.Role), target))
		}
		summary += q.Text(" 同步变更 ", " Related changes: ") + strings.Join(changes, q.Text("、", ", ")) + q.Text("。", ".")
	}
	if f.Pending != uuid.Nil() {
		summary += q.Text(" 一并撤销此成员的待处理邀请。", " Also revoke the member's pending invitation.")
	}
	return summary, ""
}
