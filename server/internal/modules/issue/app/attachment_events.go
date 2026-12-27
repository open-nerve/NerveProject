package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AttachmentChangeStore writes the activity and issue stamp in the existing
// transaction under the publisher's project write lock; it never opens one.
type AttachmentChangeStore interface {
	// AttachmentIssue reads the work item; without a transaction in ctx it is
	// an error, before anything is written.
	AttachmentIssue(ctx context.Context, id uuid.UUID) (domain.Issue, bool, error)
	InsertActivities(ctx context.Context, rows []ActivityRow) error
	MarkChanged(ctx context.Context, r ChangedRows) error
}

func NewAttachmentChanges(rows AttachmentChangeStore) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "issue_attachment_changes", Types: []string{"asset.attachment_added", "asset.attachment_deleted"},
		Handle: func(ctx context.Context, event shared.Event) error {
			id, added, err := attachmentIssue(event)
			if err != nil {
				return err
			}
			item, found, err := rows.AttachmentIssue(ctx, id)
			if err != nil {
				return err
			}
			if !found || item.WorkspaceID != event.WorkspaceID || item.ProjectID != event.ProjectID {
				return errors.New("attachment change does not match its issue")
			}
			if err := rows.InsertActivities(ctx, []ActivityRow{{ID: uuid.NewV7(), WorkspaceID: event.WorkspaceID,
				ProjectID: event.ProjectID, IssueID: id, ActorID: event.ActorID, At: event.OccurredAt,
				Activity: domain.AttachmentActivity(event.Entity.ID, added)}}); err != nil {
				return err
			}
			return rows.MarkChanged(ctx, ChangedRows{IDs: []uuid.UUID{id}, By: *event.ActorID, At: event.OccurredAt})
		}}
}

func attachmentIssue(e shared.Event) (uuid.UUID, bool, error) {
	invalid := errors.New("invalid attachment change event")
	if e.ID == uuid.Nil() || e.Entity.Kind != "asset" || e.Entity.ID == uuid.Nil() || e.WorkspaceID == uuid.Nil() ||
		e.ProjectID == uuid.Nil() || e.ActorID == nil || *e.ActorID == uuid.Nil() || e.OccurredAt.IsZero() || len(e.Changes) != 1 {
		return uuid.Nil(), false, invalid
	}
	c := e.Changes[0]
	if c.Field != "issue" || c.Old != nil || c.New != nil {
		return uuid.Nil(), false, invalid
	}
	switch e.Type {
	case "asset.attachment_added":
		if c.NewID != nil && *c.NewID != uuid.Nil() && c.OldID == nil {
			return *c.NewID, true, nil
		}
	case "asset.attachment_deleted":
		if c.OldID != nil && *c.OldID != uuid.Nil() && c.NewID == nil {
			return *c.OldID, false, nil
		}
	}
	return uuid.Nil(), false, invalid
}
