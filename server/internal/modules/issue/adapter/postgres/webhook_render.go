package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// WebhookIssueRow reads the work item id as a webhook render decides on it
// (M8 P2c spec 2.9), deleted or not, in the transaction ctx carries; found
// is false when it is not there.
func (s *Store) WebhookIssueRow(ctx context.Context, id uuid.UUID) (app.WebhookRow, bool, error) {
	r, err := s.queries(ctx).WebhookIssueRow(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.WebhookRow{}, false, nil
	case err != nil:
		return app.WebhookRow{}, false, fmt.Errorf("read work item %s for a webhook: %w", id, err)
	}
	return app.WebhookRow{WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: id, CreatedByID: r.CreatedByID, Deleted: r.Deleted}, true, nil
}

// WebhookCommentRow reads the comment id and its work item as a webhook
// render decides on it (M8 P2c spec 2.9), either deleted or not, in the
// transaction ctx carries; found is false when it is not there.
func (s *Store) WebhookCommentRow(ctx context.Context, id uuid.UUID) (app.WebhookRow, bool, error) {
	r, err := s.queries(ctx).WebhookCommentRow(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.WebhookRow{}, false, nil
	case err != nil:
		return app.WebhookRow{}, false, fmt.Errorf("read comment %s for a webhook: %w", id, err)
	}
	return app.WebhookRow{WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, CreatedByID: r.CreatedByID, Deleted: r.Deleted},
		true, nil
}
