package bootstrap

import (
	"context"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func personalArea(q mcp.Query) string {
	switch q.Tool {
	case "manage_workspace":
		return "admin_workspace"
	case "manage_webhook", "inspect_webhook":
		return "admin_hook"
	case "manage_members", "manage_invitations":
		return "admin_member"
	case "start_project", "manage_project", "manage_workflow":
		return "admin_project"
	case "list_intake", "submit_intake", "edit_intake", "triage_intake", "manage_drafts":
		return "intake"
	case "manage_web_links":
		if strings.HasPrefix(q.Right, "P.") {
			return "planning"
		}
	case "plan_overview", "manage_cycle", "manage_module", "transfer_cycle", "use_view", "save_view", "organize_shortcuts", "display_preferences":
		return "planning"
	case "get_notifications", "update_notifications":
		return "notifications"
	case "get_files", "attach_file", "manage_file":
		return "files"
	}
	return ""
}

func (c composition) preparePersonal(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	ctx = q.PersonalScope(ctx)
	switch personalArea(q) {
	case "admin_workspace":
		return c.prepareWorkspaceAdmin(ctx, q)
	case "admin_hook":
		return c.prepareHookAdmin(ctx, q)
	case "admin_member":
		return c.prepareMemberAdmin(ctx, q)
	case "admin_project":
		return c.prepareProjectAdmin(ctx, q)
	case "notifications":
		return c.prepareNotifications(ctx, q)
	case "files":
		return c.prepareFiles(ctx, q)
	case "intake":
		return c.prepareIntake(ctx, q)
	case "planning":
		return c.preparePlanning(ctx, q)
	}
	return mcp.OperationPlan{}, mcp.Answer{}, mcp.ErrUnknownTool
}

func (c composition) personalProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	ctx = q.PersonalScope(ctx)
	switch r.Tool {
	case "manage_workspace":
		if len(r.Receipts) > 0 && r.Receipts[0].Code == "A.create_workspace" {
			a.Data["reauthorize"] = true
			a.Summary = q.Text("工作区已创建。此连接只能核对结果，请本人重新授权新工作区。", "Workspace created. This connection can only check the result. Ask the user to authorize the new workspace.")
		}
		return nil
	case "start_project", "manage_project", "manage_workflow":
		return c.projectAdminProgress(ctx, q, r, a)
	case "manage_webhook", "inspect_webhook":
		return c.hookAdminProgress(ctx, q, r, a)
	case "manage_members", "manage_invitations":
		return c.memberAdminProgress(ctx, q, r, a)
	}
	if err := c.intakeProgress(ctx, q, r, a); err != nil {
		return err
	}
	if err := c.planningProgress(ctx, q, r, a); err != nil {
		return err
	}
	if err := c.notificationProgress(ctx, q, r, a); err != nil {
		return err
	}
	return c.fileProgress(ctx, q, r, a)
}

func (c composition) personalBrief(ctx context.Context, q mcp.Query) (mcp.Answer, error) {
	if q.Right == "R.brief_cycle" {
		var result mcp.Answer
		err := c.briefPlanning(q.PersonalScope(ctx), q, &result)
		return result, err
	}
	a, err := (mcp.Contracts{}).Brief(ctx, q, briefReader{c.live.issue})
	if err != nil || a.Status != "ok" {
		return a, err
	}
	err = c.briefIntake(q.PersonalScope(ctx), q, &a)
	if err != nil {
		return a, err
	}
	return a, c.briefNotifications(q.PersonalScope(ctx), q, &a)
}
