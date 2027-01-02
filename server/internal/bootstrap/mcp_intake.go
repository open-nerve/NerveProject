package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type intakePort struct{ nativePort }

func (p intakePort) ReadIntake(ctx context.Context, id uuid.UUID, status, cursor string) ([]mcp.IntakeItem, int64, string, error) {
	project, err := p.Project(ctx, id)
	if err != nil {
		return nil, 0, "", err
	}
	if !project.IntakeView {
		return nil, 0, "", shared.ErrNotVisible
	}
	rows, total, next, err := p.c.live.issue.ReadIntake(ctx, id, status, cursor)
	if err != nil {
		return nil, 0, "", err
	}
	out := make([]mcp.IntakeItem, len(rows))
	for i, r := range rows {
		out[i] = mcp.IntakeItem(r)
	}
	return out, total, next, nil
}
func (p intakePort) CountIntake(ctx context.Context, slug string) (map[uuid.UUID]int64, error) {
	return p.c.live.issue.CountIntake(ctx, slug)
}
func (c composition) prepareIntake(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	return (mcp.Contracts{}).PlanIntake(ctx, q, mcpDirectory{c}, detailPort{c.live.issue}, intakePort{nativePort{c}})
}

// Reproject only confirmed effects under current permissions. In particular a
// consumed draft must not acquire a fresh reference on receipt replay.
func (c composition) intakeProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if r.Tool == "triage_intake" && a.Status == "partial" && r.StepCount == 2 && len(r.Receipts) == 1 && r.Receipts[0].Code == "T.accept" {
		a.Summary += q.Text(" 投稿已受理，请勿再次分诊。", " The submission was accepted. Do not triage it again.")
		if a.Next == nil {
			a.Summary += q.Text(
				" 请先核对操作回执和当前工作项，获重新授权后仅用 update_issue 补办确定未提交的字段，或交由本人处理。",
				" Check the receipt and current issue first. After reauthorization, use update_issue only for fields confirmed uncommitted, or "+
					"leave them to the user.",
			)
		}
	}
	rows, _ := a.Data["effects"].([]map[string]any)
	for i, rc := range r.Receipts {
		if i >= len(rows) || len(rc.Resources) < 2 {
			continue
		}
		row := rows[i]
		if rc.Code == "B.update" || rc.Code == "B.create" {
			project, id := rc.Resources[0], rc.Resources[1]
			if project == q.Workspace {
				project = uuid.Nil()
			}
			allowed := q.CoversTarget(project, rc.Code, "B.get", "B.get:action", "B.get:draft")
			if allowed && c.live.issue.HasOwnDraft(q.PersonalScope(ctx), q.Workspace, project, id) {
				row["resource_ref"], row["revision"] = q.Ref("draft", project, id), rc.Revision
			}
		}
		if row["ref"] == nil {
			continue
		}
		status := map[string]string{"W.submit": "pending", "T.snooze": "snoozed", "T.unsnooze": "pending", "T.accept": "accepted", "T.decline": "declined", "T.duplicate": "duplicate"}[rc.Code]
		if status != "" {
			row["intake_status"] = status
		}
	}
	return nil
}

func (c composition) briefIntake(ctx context.Context, q mcp.Query, a *mcp.Answer) error {
	projects := q.Allowed(q.Right)
	if raw, ok := q.Args["project"].(string); ok {
		project, found := q.Project(raw, q.Right)
		if !found {
			return nil
		}
		projects = []mcp.Project{project}
	}
	var grants []shared.ProjectGrant
	for _, p := range projects {
		if p.Keys["R.intake_count"] {
			grants = append(grants, shared.ProjectGrant{ProjectID: p.ID, OwnOnly: p.OwnOnly})
		}
	}
	if len(grants) == 0 {
		return nil
	}
	counts, err := c.live.issue.CountIntake(shared.WithProjectScope(ctx, q.User, q.Workspace, grants), q.Slug)
	if err != nil {
		return err
	}
	var pending int64
	for _, n := range counts {
		pending += n
	}
	a.Data["intake_pending"] = pending
	return nil
}
