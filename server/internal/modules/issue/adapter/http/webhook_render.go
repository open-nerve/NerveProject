package httpadapter

import (
	"context"
	"encoding/json"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WebhookRenderUseCase is app.WebhookRender.
type WebhookRenderUseCase interface {
	Issue(ctx context.Context, reader, id uuid.UUID) (app.RenderedIssue, error)
	Comment(ctx context.Context, reader, id uuid.UUID) (app.RenderedComment, error)
}

// WebhookRenderer is the module's render port of a webhook delivery (M8 P2c
// spec 2.9): app.WebhookRender's answer as shared.Rendering, the data of a
// visible one in its contract shape, read in the transaction ctx carries.
type WebhookRenderer struct{ uc WebhookRenderUseCase }

// NewWebhookRenderer returns the port over uc.
func NewWebhookRenderer(uc WebhookRenderUseCase) WebhookRenderer { return WebhookRenderer{uc: uc} }

// RenderIssue renders the work item id for reader: a visible one's data is
// WebhookIssue (webhookIssue); a gone one's project is its project.
func (w WebhookRenderer) RenderIssue(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	r, err := w.uc.Issue(ctx, reader, id)
	if err != nil || r.Seen != shared.RenderVisible {
		return shared.Rendering{Seen: r.Seen, ProjectID: r.ProjectID}, err
	}
	return rendered(webhookIssue(r.Issue))
}

// RenderComment renders the comment id for reader: a visible one's data is
// IssueComment, as a page of comments shows it (commentDetail); a gone one's
// project and work item are its own.
func (w WebhookRenderer) RenderComment(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	r, err := w.uc.Comment(ctx, reader, id)
	if err != nil || r.Seen != shared.RenderVisible {
		return shared.Rendering{Seen: r.Seen, ProjectID: r.ProjectID, IssueID: r.IssueID}, err
	}
	return rendered(commentDetail(r.Comment))
}

// rendered is the visible rendering whose data is v.
func rendered(v any) (shared.Rendering, error) {
	data, err := json.Marshal(v)
	if err != nil {
		return shared.Rendering{Seen: shared.RenderVisible}, fmt.Errorf("marshal a webhook's data: %w", err)
	}
	return shared.Rendering{Seen: shared.RenderVisible, JSON: data}, nil
}

// webhookIssue is i as a delivery gives it (M8 design 3.2): its detail
// (issueDetail) without is_subscribed and sub_issues_count, which are the
// reader's.
func webhookIssue(i domain.Issue) gen.WebhookIssue {
	d := issueDetail(i)
	return gen.WebhookIssue{DescriptionHTML: d.DescriptionHTML, Intake: d.Intake, ID: d.ID, WorkspaceID: d.WorkspaceID, ProjectID: d.ProjectID,
		SequenceID: d.SequenceID, Name: d.Name, StateID: d.StateID, Priority: d.Priority, StartDate: d.StartDate, TargetDate: d.TargetDate,
		ParentID: d.ParentID, SortOrder: d.SortOrder, CompletedAt: d.CompletedAt, ArchivedAt: d.ArchivedAt, AssigneeIds: d.AssigneeIds,
		LabelIds: d.LabelIds, CycleID: d.CycleID, ModuleIds: d.ModuleIds, LinkCount: d.LinkCount, AttachmentCount: d.AttachmentCount,
		CreatedByID: d.CreatedByID, UpdatedByID: d.UpdatedByID, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt}
}
