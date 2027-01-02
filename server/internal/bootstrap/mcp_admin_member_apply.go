package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (c composition) applyMemberAdmin(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	if s.Right == "M.invite" {
		return mcp.NativeReceipt{}, shared.ErrNotVisible
	}
	receipt, _, err := c.changeMembership(ctx, s, h)
	return receipt, err
}

func (c composition) handoffInvitations(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, identity.HandoffResult, error) {
	if s.Right != "M.invite" {
		return mcp.NativeReceipt{}, identity.HandoffResult{}, shared.ErrNotVisible
	}
	return c.changeMembership(ctx, s, h)
}

func (c composition) changeMembership(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, identity.HandoffResult, error) {
	var receipt mcp.NativeReceipt
	var result identity.HandoffResult
	var cmd memberCommand
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.UserID != h.Binding.User || actor.GrantID == uuid.Nil() || actor.GrantID != h.Binding.Grant ||
		s.Workspace == uuid.Nil() || h.Binding.Workspace != s.Workspace || s.Area != "admin_member" || s.Expected == "" ||
		h.Protect == nil || h.Receipt == nil || h.OperationID == uuid.Nil() || json.Unmarshal(s.Payload, &cmd) != nil {
		return receipt, result, shared.ErrNotVisible
	}
	err = c.tx.requests.WithinTx(ctx, func(ctx context.Context) error {
		protected := false
		ctx = shared.WithDelegatedChange(ctx, func(ctx context.Context) error {
			if protected {
				return mcp.ErrOperationState
			}
			f, err := c.inspectMember(ctx, s, cmd, true)
			if err != nil {
				return err
			}
			impact := f.impact(s, cmd)
			if !impact.Changed || impact.Stamp != s.Expected {
				return mcp.ErrOperationState
			}
			// The guard locks all targets exclusively and the caller for share
			// in one globally ordered pass, then revalidates the delegation.
			if err := h.Protect(ctx, impact); err != nil {
				return err
			}
			fresh, err := c.inspectMember(ctx, s, cmd, false)
			if err != nil {
				return err
			}
			if fresh.impact(s, cmd).Stamp != s.Expected {
				return mcp.ErrOperationState
			}
			protected = true
			receipt.Count = impact.Count
			return nil
		})
		receipt.Project, receipt.Resource, receipt.Changed = s.Project, s.Resource, true
		receipt.Fields = []string{"membership"}
		var runErr error
		switch s.Right {
		case "M.add":
			receipt.Resource, runErr = c.live.project.AddDelegatedMember(ctx, s.Project, s.Resource, cmd.Role)
		case "M.set_role":
			if s.Project == uuid.Nil() {
				runErr = c.live.workspace.SetDelegatedRole(ctx, s.Resource, cmd.Role)
			} else {
				runErr = c.live.project.SetDelegatedRole(ctx, s.Resource, cmd.Role)
			}
		case "M.remove":
			if s.Project == uuid.Nil() {
				runErr = c.live.workspace.RemoveDelegatedMember(ctx, s.Resource)
			} else {
				runErr = c.live.project.RemoveDelegatedMember(ctx, s.Resource)
			}
		case "M.invite":
			items, err := c.live.workspace.ClaimNewInvitations(ctx, c.workspace, s.Workspace, cmd.Slug, cmd.Addresses, cmd.Role)
			if err != nil {
				return err
			}
			result.Status = "invites_created"
			receipt.Fields = []string{"invitations_created", "invitation_claim_accepted"}
			for _, row := range items {
				receipt.Targets = append(receipt.Targets, row.ID)
				result.Invitations = append(result.Invitations, identity.HandoffInvitation{ID: row.ID, Email: row.Email, Token: row.Token})
			}
		case "M.invite_role":
			receipt.Fields = []string{"invitation_role"}
			runErr = c.live.workspace.SetInvitationRole(ctx, s.Resource, cmd.Role)
		case "M.revoke_invite":
			receipt.Fields = []string{"invitation_revoked"}
			runErr = c.live.workspace.RevokeInvitation(ctx, s.Resource)
		default:
			return shared.ErrNotVisible
		}
		if runErr != nil {
			return runErr
		}
		if !protected {
			return mcp.ErrOperationState
		}
		return h.Receipt(ctx, receipt)
	})
	if err != nil {
		return mcp.NativeReceipt{}, identity.HandoffResult{}, err
	}
	return receipt, result, nil
}

func (c composition) memberAdminProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if r.Tool != "manage_members" && r.Tool != "manage_invitations" || a.Data == nil {
		return nil
	}
	if r.Tool == "manage_invitations" && r.External && (a.Status == "approval_required" || a.Status == "pending") {
		a.Summary = q.Text(
			"邀请尚未确认。请本人在原会话批准并领取链接，再查操作状态。创建邀请不会发送邮件。",
			"Invitation pending. Ask the user to approve it in the original session and collect the link, then check the operation status. "+
				"No email will be sent.",
		)
	}
	if len(r.Receipts) != 1 {
		return nil
	}
	rc := r.Receipts[0]
	if r.Tool == "manage_invitations" {
		if !q.AllProjects || !q.WorkspaceKeys[rc.Code] {
			return nil
		}
		a.Data["affected"] = rc.Count
		if rc.Code == "M.invite" {
			a.Summary = fmt.Sprintf(q.Text(
				"已创建 %d 份邀请，未发送邮件。链接请本人在工作区设置核对。",
				"Created %d invitations. No email was sent. Ask the user to check the links in workspace settings.",
			), rc.Count)
			if q.WorkspaceKeys["M.invites"] {
				items := []planArgs{}
				for _, id := range rc.Targets {
					row, err := c.workspace.AdminInvitation(ctx, q.Workspace, id)
					if err == nil {
						items = append(items, invitationItem(q, row))
					}
				}
				if len(items) == len(rc.Targets) && len(items) > 0 && len(items) <= 8 {
					a.Data["items"] = items
				}
			}
		}
		return nil
	}
	if len(rc.Resources) != 2 {
		return nil
	}
	parent, id := rc.Resources[0], rc.Resources[1]
	q.Projects = q.FullProjects()
	if parent == q.Workspace {
		if !q.AllProjects || !q.WorkspaceKeys[rc.Code] {
			return nil
		}
		if rc.Code != "M.remove" && q.WorkspaceKeys["R.member"] {
			if _, err := c.workspace.AdminMemberAccount(ctx, q.Workspace, id); err == nil {
				a.Data["person"] = q.Ref("existing_member", uuid.Nil(), id)
			}
		}
	} else {
		p, ok := q.Project(q.Ref("project", parent, parent), rc.Code)
		if !ok {
			return nil
		}
		if rc.Code != "M.remove" && p.Keys["R.member"] {
			if _, err := c.project.ProjectMemberAccount(ctx, q.Workspace, parent, id); err == nil {
				a.Data["person"] = q.Ref("existing_member", parent, id)
			}
		}
	}
	a.Data["affected"] = rc.Count
	a.Summary = fmt.Sprintf(q.Text(
		"已核对提交记录，共变更 %d 条成员或关联记录。权限以当前工作区和项目设置为准。",
		"Verified %d membership or related changes. Current workspace and project settings determine access.",
	), rc.Count)
	return nil
}
