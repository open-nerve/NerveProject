package httpadapter

import (
	"context"
	"encoding/json"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WebhookRenderUseCase is app.WebhookRender.
type WebhookRenderUseCase interface {
	Project(ctx context.Context, reader, id uuid.UUID) (app.RenderedProject, error)
}

// WebhookRenderer is the module's render port of a webhook delivery (M8 P2c
// spec 2.9): app.WebhookRender's answer as shared.Rendering, the data of a
// visible one in its contract shape, read in the transaction ctx carries.
type WebhookRenderer struct{ uc WebhookRenderUseCase }

// NewWebhookRenderer returns the port over uc.
func NewWebhookRenderer(uc WebhookRenderUseCase) WebhookRenderer { return WebhookRenderer{uc: uc} }

// RenderProject renders the project id for reader: a visible one's data is
// WebhookProject (webhookProject); a gone one's is its id alone, which the
// webhook's domain composes.
func (w WebhookRenderer) RenderProject(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	r, err := w.uc.Project(ctx, reader, id)
	if err != nil || r.Seen != shared.RenderVisible {
		return shared.Rendering{Seen: r.Seen}, err
	}
	data, err := json.Marshal(webhookProject(r.Project))
	if err != nil {
		return shared.Rendering{Seen: shared.RenderVisible}, fmt.Errorf("marshal a webhook's data: %w", err)
	}
	return shared.Rendering{Seen: shared.RenderVisible, JSON: data}, nil
}

// webhookProject is p as a delivery gives it (M8 design 3.2): as project
// shows it, without member_role and sort_order, which are the reader's, and
// without cover_image_url and cover_image_url_expires_at, as no payload
// carries a signed address: its cover is cover_image_asset_id or
// cover_builtin_id.
func webhookProject(p domain.Project) gen.WebhookProject {
	d := project(p)
	return gen.WebhookProject{ID: d.ID, WorkspaceID: d.WorkspaceID, Name: d.Name, Description: d.Description, Identifier: d.Identifier,
		Network: d.Network, ProjectLeadID: d.ProjectLeadID, DefaultAssigneeID: d.DefaultAssigneeID, CycleView: d.CycleView, ModuleView: d.ModuleView,
		IssueViewsView: d.IssueViewsView, IntakeView: d.IntakeView, GuestViewAllFeatures: d.GuestViewAllFeatures, ArchiveIn: d.ArchiveIn,
		ArchivedAt: d.ArchivedAt, LogoProps: d.LogoProps, Timezone: d.Timezone, CoverImageAssetID: d.CoverImageAssetID,
		CoverBuiltinID: d.CoverBuiltinID, MemberIds: d.MemberIds, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt}
}
