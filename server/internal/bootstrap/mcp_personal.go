package bootstrap

import (
	"context"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func personalArea(q mcp.Query) string {
	switch q.Tool {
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
