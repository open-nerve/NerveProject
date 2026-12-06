package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewForgetDeletedWorkspace soft-deletes, within a workspace's deletion's
// transaction, the workspace's webhooks at the event's moment and by its
// actor, one statement (M8 design 4.3, M8 P2b spec §2.7, R12): the rows are
// few, so nothing is enqueued. The type is the string the workspace module
// publishes; it is not imported. The event is validated before any write
// in each field the subscriber uses (isWorkspaceDeletion); a malformed one
// is refused, and its publisher's write with it.
func NewForgetDeletedWorkspace(store ForgetStore) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "webhook_forget_deleted_workspace", Types: []string{"workspace.deleted"}, Handle: func(ctx context.Context, e shared.Event) error {
		if !isWorkspaceDeletion(e) {
			return errors.New("invalid workspace deletion event shape")
		}
		return store.ForgetWorkspace(ctx, e.WorkspaceID, e.OccurredAt, *e.ActorID)
	}}
}

// isWorkspaceDeletion tells whether e is a workspace's deletion as the
// workspace module writes it, in what the subscriber uses: its type, the
// workspace as its entity, a moment and an actor who is an account.
func isWorkspaceDeletion(e shared.Event) bool {
	return e.Type == "workspace.deleted" && e.Entity.Kind == "workspace" && e.Entity.ID == e.WorkspaceID && e.WorkspaceID != uuid.Nil() &&
		e.ActorID != nil && *e.ActorID != uuid.Nil() && !e.OccurredAt.IsZero()
}
