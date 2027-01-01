package issue

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DetailItem is a visible work item without markup, intake data, asset
// addresses, or related objects. An ID is meaningful only within its parent.
type DetailItem struct {
	ID, ProjectID, WorkspaceID, StateID uuid.UUID
	ParentID                            *uuid.UUID
	SequenceID                          int
	Name, Priority, Description         string
	TargetDate                          *shared.Date
	UpdatedAt                           time.Time
	Archived                            bool
}

// ReadTarget uses the same locators and snapshots as the native detail
// endpoints. A supplied stable parent must be the item's actual parent.
func (m *Module) ReadTarget(ctx context.Context, slug, key string, project, id uuid.UUID, body bool) (DetailItem, error) {
	if !shared.ProjectScoped(ctx) {
		return DetailItem{}, shared.ErrNotVisible
	}
	var i domain.Issue
	var err error
	switch {
	case key != "" && project == uuid.Nil() && id == uuid.Nil():
		i, err = m.uc.GetIssueByIdentifier.Execute(ctx, slug, key)
	case key == "" && project != uuid.Nil() && id != uuid.Nil():
		i, err = m.uc.GetIssue.Execute(ctx, id)
	default:
		return DetailItem{}, shared.ErrNotVisible
	}
	if err != nil {
		return DetailItem{}, err
	}
	if id != uuid.Nil() && (i.ProjectID != project || i.ID != id) {
		return DetailItem{}, shared.ErrNotVisible
	}
	out := DetailItem{ID: i.ID, ProjectID: i.ProjectID, WorkspaceID: i.WorkspaceID, StateID: i.StateID, ParentID: i.ParentID, SequenceID: i.SequenceID, Name: i.Name, Priority: string(i.Priority), TargetDate: i.TargetDate, UpdatedAt: i.UpdatedAt, Archived: i.ArchivedAt != nil}
	if body && i.DescriptionStripped != nil {
		out.Description = *i.DescriptionStripped
	}
	return out, nil
}
