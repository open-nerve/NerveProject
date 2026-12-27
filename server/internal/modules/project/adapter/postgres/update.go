package postgresadapter

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
)

// UpdateProject changes the fields p gives of the project id, by the
// account by at now; the others keep their values. An identifier or a name
// another undeleted project of the workspace has is domain.ErrIdentifierTaken
// or domain.ErrNameTaken.
func (s *Store) UpdateProject(ctx context.Context, id uuid.UUID, p domain.ProjectPatch, by uuid.UUID, now time.Time) error {
	arg := gen.UpdateProjectParams{
		SetCoverImage: p.SetCoverImage, CoverImageAssetID: p.CoverImageAssetID, SetCoverBuiltin: p.SetCoverBuiltin, CoverBuiltinID: p.CoverBuiltinID,
		ID: id, Name: p.Name, Description: p.Description, Identifier: p.Identifier, SetLead: p.SetLead, ProjectLeadID: p.LeadID,
		SetDefaultAssignee: p.SetDefaultAssignee, DefaultAssigneeID: p.DefaultAssigneeID, CycleView: p.CycleView, ModuleView: p.ModuleView,
		IssueViewsView: p.IssueViewsView, IntakeView: p.IntakeView, GuestViewAllFeatures: p.GuestViewAllFeatures, Timezone: p.Timezone,
		UpdatedBy: by, Now: now,
	}
	if p.Network != nil {
		network := int16(*p.Network)
		arg.Network = &network
	}
	if p.ArchiveIn != nil {
		months := int32(*p.ArchiveIn)
		arg.ArchiveIn = &months
	}
	if p.LogoProps != nil {
		logo, err := json.Marshal(*p.LogoProps)
		if err != nil {
			return fmt.Errorf("update project %s: %w", id, err)
		}
		arg.LogoProps = logo
	}
	return taken(fmt.Sprintf("update project %s", id), s.queries(ctx).UpdateProject(ctx, arg))
}

// SetArchived archives the project id at now, or unarchives it, by the
// account by (app.ProjectArchiver).
func (s *Store) SetArchived(ctx context.Context, id uuid.UUID, archived bool, by uuid.UUID, now time.Time) error {
	if err := s.queries(ctx).SetArchived(ctx, gen.SetArchivedParams{ID: id, Archived: archived, UpdatedBy: by, Now: now}); err != nil {
		return fmt.Errorf("set project %s archived %v: %w", id, archived, err)
	}
	return nil
}
