package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
)

// WebhookCycleRow reads the cycle id as a webhook render decides on it (M8
// P2c spec 2.9), deleted or not, in the transaction ctx carries; found is
// false when it is not there.
func (s *Store) WebhookCycleRow(ctx context.Context, id uuid.UUID) (app.WebhookRow, bool, error) {
	r, err := s.queries(ctx).WebhookCycleRow(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.WebhookRow{}, false, nil
	case err != nil:
		return app.WebhookRow{}, false, fmt.Errorf("read cycle %s for a webhook: %w", id, err)
	}
	return app.WebhookRow{WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, CreatedByID: r.CreatedByID, Deleted: r.Deleted}, true, nil
}

// WebhookModuleRow reads the module id as WebhookCycleRow reads a cycle.
func (s *Store) WebhookModuleRow(ctx context.Context, id uuid.UUID) (app.WebhookRow, bool, error) {
	r, err := s.queries(ctx).WebhookModuleRow(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.WebhookRow{}, false, nil
	case err != nil:
		return app.WebhookRow{}, false, fmt.Errorf("read module %s for a webhook: %w", id, err)
	}
	return app.WebhookRow{WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, CreatedByID: r.CreatedByID, Deleted: r.Deleted}, true, nil
}
