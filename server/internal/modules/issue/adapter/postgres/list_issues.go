package postgresadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// List reads the page, or the first page of each nonempty group or cell in
// their order, each with its lookahead, in the caller's transaction. Each
// total counts all matched issues before the cursor; child counts already
// follow the caller's project scope and must not be recomputed by the caller.
func (s *Store) List(ctx context.Context, in app.ListRead) ([]app.ListRecord, error) {
	params, err := listParameters(in)
	if err != nil {
		return nil, err
	}
	rows, err := s.queries(ctx).ListIssues(ctx, params)
	if err != nil {
		return nil, err
	}
	out := make([]app.ListRecord, len(rows))
	for n, r := range rows {
		out[n], err = listRecord(r, in.Query.Order)
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

// listRecord reads no intake row: a list holds no work item in triage (its state
// catalog leaves the triage state out), and its rows leave Intake nil (M7
// P2a spec 2.3).
func listRecord(r gen.ListIssuesRow, order domain.ListOrder) (app.ListRecord, error) {
	position, err := listPosition(r, order)
	if err != nil {
		return app.ListRecord{}, err
	}
	return app.ListRecord{Total: r.Total, GroupKey: r.GroupKey, GroupTotal: r.GroupTotal, SubGroupKey: r.SubGroupKey, SubgroupTotal: r.SubgroupTotal, CellTotal: r.CellTotal, Position: position, Issue: domain.Issue{
		ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, SequenceID: int(r.SequenceID), Name: r.Name, StateID: r.StateID,
		Priority: domain.Priority(r.Priority), StartDate: dayOf(r.StartDate), TargetDate: dayOf(r.TargetDate), ParentID: r.ParentID,
		SortOrder: r.SortOrder, CompletedAt: r.CompletedAt, ArchivedAt: r.ArchivedAt, CreatedByID: r.CreatedByID, UpdatedByID: r.UpdatedByID, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		AssigneeIDs: r.AssigneeIds, LabelIDs: r.LabelIds, CycleID: r.CycleID, ModuleIDs: r.ModuleIds, SubIssuesCount: int(r.SubIssuesCount), LinkCount: r.LinkCount, AttachmentCount: r.AttachmentCount,
	}}, nil
}
