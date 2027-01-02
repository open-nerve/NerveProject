package app

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type BriefRange struct {
	Workspace   uuid.UUID
	Project     *uuid.UUID
	Focus       string
	Dates       map[uuid.UUID]string
	First, Last *time.Time
	Open        []string
}
type BriefGroup struct {
	ProjectID                              uuid.UUID
	Total, Overdue, DueToday, Later, NoDue int64
	Evidence                               []int32
}
type BriefRows interface {
	ReadBrief(context.Context, uuid.UUID, BriefRange, []VisibleProject, []uuid.UUID) ([]BriefGroup, error)
}
type IssueBrief struct {
	Authorizer shared.Authorizer
	Projects   VisibleProjects
	States     ListStateCatalog
	Rows       BriefRows
}

// Execute is called in the enclosing read snapshot. It shares the search
// gate, list scope and batched state directory with regular work item reads.
func (u IssueBrief) Execute(ctx context.Context, in BriefRange) ([]BriefGroup, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() {
		return nil, shared.ErrNotVisible
	}
	if _, err = u.Authorizer.Authorize(ctx, actor, domain.ActionSearch, shared.Target{WorkspaceID: in.Workspace}); err != nil {
		return nil, err
	}
	rows, err := u.Projects.Visible(ctx, in.Workspace, actor.UserID)
	if err != nil {
		return nil, err
	}
	selected := make([]VisibleProject, 0, len(rows))
	for _, p := range rows {
		if in.Dates[p.ID] != "" {
			selected = append(selected, p)
		}
	}
	if in.Project != nil && !slices.ContainsFunc(selected, func(p VisibleProject) bool { return p.ID == *in.Project }) {
		return nil, shared.ErrNotVisible
	}
	if len(selected) == 0 {
		return nil, shared.ErrNotVisible
	}
	states, err := u.States.ListStates(ctx, projectIDs(selected))
	if err != nil {
		return nil, err
	}
	var ids []uuid.UUID
	for _, s := range states {
		if slices.Contains(in.Open, string(s.Group)) {
			ids = append(ids, s.ID)
		}
	}
	counted, err := u.Rows.ReadBrief(ctx, actor.UserID, in, selected, ids)
	if err != nil {
		return nil, err
	}
	byID := map[uuid.UUID]BriefGroup{}
	for _, r := range counted {
		byID[r.ProjectID] = r
	}
	result := make([]BriefGroup, 0, len(selected))
	for _, p := range selected {
		if in.Project == nil || p.ID == *in.Project {
			row := byID[p.ID]
			row.ProjectID = p.ID
			result = append(result, row)
		}
	}
	return result, nil
}
