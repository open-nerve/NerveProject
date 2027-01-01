package project

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type AdminCommand = app.AdminCommand
type AdminView = app.AdminView

func (m *Module) InspectAdministration(ctx context.Context, s AdminCommand) (AdminView, error) {
	return m.admin.Inspect(ctx, s)
}
func (m *Module) AdministrationRevision(ctx context.Context, id uuid.UUID) (AdminView, error) {
	return m.admin.Revision(ctx, id)
}

// ChangeSettings keeps the write gate outside the transaction. Its receipt
// callback is the last participant in that same native transaction.
func (m *Module) ChangeSettings(ctx context.Context, s AdminCommand, save func(context.Context) error) error {
	if s.Right != "J.update" || save == nil || !shared.DelegatedChange(ctx) {
		return shared.ErrNotVisible
	}
	_, err := m.uc.UpdateProject.Execute(app.WithUpdateReceipt(ctx, save), s.Project, s.Patch())
	return err
}

// Other administration commands join their caller's transaction. Return the
// actual native ID for subsequent, explicitly planned initialization steps.
func (m *Module) ApplyAdministration(ctx context.Context, s AdminCommand) (uuid.UUID, error) {
	if !shared.DelegatedChange(ctx) {
		return uuid.Nil(), shared.ErrNotVisible
	}
	c := m.uc
	switch s.Right {
	case "J.create":
		row, err := c.CreateProject.Execute(ctx, s.Slug, s.Creation())
		return row.ID, err
	case "J.archive":
		row, err := c.ArchiveProject.Execute(ctx, s.Project)
		return row.ID, err
	case "J.unarchive":
		row, err := c.UnarchiveProject.Execute(ctx, s.Project)
		return row.ID, err
	case "J.delete":
		return s.Project, c.DeleteProject.Execute(ctx, s.Project)
	case "J.join":
		row, err := c.JoinProject.Execute(ctx, s.Project)
		return row.ID, err
	case "J.leave":
		return s.Project, c.LeaveProject.Execute(ctx, s.Project)
	case "J.create_workflow":
		if s.Kind == "state" {
			row, err := c.CreateState.Execute(ctx, s.Project, s.NewState())
			return row.ID, err
		}
		if s.Kind == "label" {
			row, err := c.CreateLabel.Execute(ctx, s.Project, s.NewLabel())
			return row.ID, err
		}
	case "J.update_workflow":
		if s.Kind == "state" {
			row, err := c.UpdateState.Execute(ctx, s.Resource, s.StatePatch())
			return row.ID, err
		}
		if s.Kind == "label" {
			row, err := c.UpdateLabel.Execute(ctx, s.Resource, s.LabelPatch())
			return row.ID, err
		}
	case "J.default":
		if s.Kind == "state" {
			return s.Resource, c.MarkDefaultState.Execute(ctx, s.Resource)
		}
	case "J.delete_workflow":
		if s.Kind == "state" {
			return s.Resource, c.DeleteState.Execute(ctx, s.Resource)
		}
		if s.Kind == "label" {
			return s.Resource, c.DeleteLabel.Execute(ctx, s.Resource)
		}
	}
	return uuid.Nil(), shared.ErrNotVisible
}
