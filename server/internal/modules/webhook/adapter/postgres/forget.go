package postgresadapter

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
)

// ForgetWorkspace soft-deletes the undeleted webhooks of the workspace
// workspaceID at at by by, in the transaction the context carries: the
// workspace's deletion's (forget.sql, M8 P2b spec §2.7, R12).
func (s *Store) ForgetWorkspace(ctx context.Context, workspaceID uuid.UUID, at time.Time, by uuid.UUID) error {
	if err := s.queries(ctx).ForgetWorkspaceWebhooks(ctx, gen.ForgetWorkspaceWebhooksParams{At: at, DeletedBy: by, WorkspaceID: workspaceID}); err != nil {
		return fmt.Errorf("delete the webhooks of workspace %s: %w", workspaceID, err)
	}
	return nil
}
