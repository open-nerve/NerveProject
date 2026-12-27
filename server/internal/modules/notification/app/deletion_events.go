package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewForgetDeletedIssue soft-deletes, within a work item's deletion's
// transaction, the work item's notifications at the event's moment and by
// its actor, none for nerve's own deletion (M7 P1b spec 2.8): one event,
// one call, for each work item of a deleted subtree.
func NewForgetDeletedIssue(rows IssueNotifications) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "forget_deleted_issue_notifications", Types: []string{"issue.deleted"}, Handle: func(ctx context.Context, e shared.Event) error {
		if e.Type != "issue.deleted" || e.Entity.Kind != "issue" || e.Entity.ID == (uuid.UUID{}) || e.OccurredAt.IsZero() || e.WorkspaceID == (uuid.UUID{}) ||
			e.ProjectID == (uuid.UUID{}) || (e.ActorID != nil && *e.ActorID == (uuid.UUID{})) {
			return errors.New("invalid work item deletion event shape")
		}
		return rows.DeleteIssueNotifications(ctx, e.WorkspaceID, e.Entity.ID, DeletionStamp{At: e.OccurredAt, By: e.ActorID})
	}}
}
