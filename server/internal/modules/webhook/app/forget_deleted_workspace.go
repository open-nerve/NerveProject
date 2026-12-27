package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewForgetDeletedWorkspace soft-deletes, within a workspace's deletion's
// transaction, the workspace's webhooks at the event's moment and by its
// actor, one statement (M8 design 4.3, M8 P2b spec §2.7, R12): the rows are
// few, so nothing is enqueued. An event that is not as a workspace's deletion
// is built (shared.ReadParentDeletion) is refused before any write, and its
// publisher's write with it.
func NewForgetDeletedWorkspace(store ForgetStore) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "webhook_forget_deleted_workspace", Types: []string{shared.EventWorkspaceDeleted}, Handle: func(ctx context.Context, e shared.Event) error {
		d, err := shared.ReadParentDeletion(e)
		if err != nil {
			return err
		}
		return store.ForgetWorkspace(ctx, d.WorkspaceID, d.At, d.By)
	}}
}
