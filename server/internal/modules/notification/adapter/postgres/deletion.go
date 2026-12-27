package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// DeleteIssueNotifications soft-deletes the undeleted notifications of a
// deleted work item at the stamp, in the transaction ctx carries
// (app.IssueNotifications, deletion.sql).
func (s *Store) DeleteIssueNotifications(ctx context.Context, workspaceID, issueID uuid.UUID, stamp app.DeletionStamp) error {
	if stamp.At.IsZero() || (stamp.By != nil && *stamp.By == (uuid.UUID{})) {
		return errors.New("invalid notification deletion stamp")
	}
	err := s.queries(ctx).DeleteIssueNotifications(ctx, gen.DeleteIssueNotificationsParams{At: stamp.At, DeletedBy: stamp.By, WorkspaceID: workspaceID, IssueID: issueID})
	if err != nil {
		return fmt.Errorf("delete the notifications of work item %s: %w", issueID, err)
	}
	return nil
}

// ProjectDeletion soft-deletes a deleted project's notifications
// (deletion.sql, spec 2.8).
func (s *Store) ProjectDeletion() []rowdeletion.Step {
	return []rowdeletion.Step{rowdeletion.Rows("notifications", s.queries, (*gen.Queries).DeleteProjectNotifications)}
}
