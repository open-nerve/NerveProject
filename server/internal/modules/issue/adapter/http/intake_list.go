package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// ListIntakeIssues serves GET /api/v0/projects/{project_id}/intake-issues
// (M7 P2b spec 2.3): the query as it was given, which the use case reads
// (domain.ParseIntakeQuery); the page as the
// use case answers it, its cursor null on the last.
func (h handler) ListIntakeIssues(ctx context.Context, req gen.ListIntakeIssuesRequestObject) (gen.ListIntakeIssuesResponseObject, error) {
	page, err := h.uc.ListIntakeIssues.Execute(ctx, req.ProjectID, httpserver.QueryFrom(ctx))
	if err != nil {
		return nil, err
	}
	data := make([]gen.IntakeIssue, len(page.Data))
	for n, i := range page.Data {
		data[n] = intakeIssueRow(i)
	}
	return gen.ListIntakeIssues200JSONResponse(gen.IntakeIssuePage{Total: page.Total, Data: data, NextCursor: listCursor(page.NextCursor)}), nil
}

// GetIntakeCounts serves GET /api/v0/workspaces/{slug}/intake-counts (M7
// P2b spec 2.6): each project the use case counts, in its order.
func (h handler) GetIntakeCounts(ctx context.Context, req gen.GetIntakeCountsRequestObject) (gen.GetIntakeCountsResponseObject, error) {
	counts, err := h.uc.CountIntakeIssues.Execute(ctx, req.Slug)
	if err != nil {
		return nil, err
	}
	data := make([]gen.IntakeCount, len(counts))
	for n, c := range counts {
		data[n] = gen.IntakeCount{ProjectID: c.ProjectID, Pending: c.Pending}
	}
	return gen.GetIntakeCounts200JSONResponse(gen.IntakeCountList{Data: data}), nil
}

// intakeIssueRow is i as the intake list shows it (spec 2.3, DP-11): the
// row a project list shows (issueRow), with its intake row, which the use
// case gives every row it lists (app.ListIntakeIssues).
func intakeIssueRow(i domain.Issue) gen.IntakeIssue {
	r := issueRow(i)
	return gen.IntakeIssue{Intake: issueIntake(*i.Intake), ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, SequenceID: r.SequenceID,
		Name: r.Name, StateID: r.StateID, Priority: r.Priority, StartDate: r.StartDate, TargetDate: r.TargetDate, ParentID: r.ParentID,
		SortOrder: r.SortOrder, CompletedAt: r.CompletedAt, ArchivedAt: r.ArchivedAt, AssigneeIds: r.AssigneeIds, LabelIds: r.LabelIds,
		CycleID: r.CycleID, ModuleIds: r.ModuleIds, SubIssuesCount: r.SubIssuesCount, LinkCount: r.LinkCount, AttachmentCount: r.AttachmentCount,
		CreatedByID: r.CreatedByID, UpdatedByID: r.UpdatedByID, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}
}
