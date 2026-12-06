package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeleteWebhook deletes a webhook by its id (deleteWebhook).
type DeleteWebhook struct{ d Deps }

// NewDeleteWebhook returns the use case over d.
func NewDeleteWebhook(d Deps) *DeleteWebhook { return &DeleteWebhook{d: d} }

// Execute soft-deletes the webhook id (M8 P2b spec §2.8, R11), through its
// decision and its locks (Deps.run): webhook.not_found for a webhook the
// caller cannot have, 403 for a role the rule refuses, before any lock;
// then, under the locks, it is deleted, and last changed, by the caller at
// the moment read after them. A deletion takes nothing over: its owner
// stays (M8 design 3.6). The 60-day purge removes it (Provide).
func (u *DeleteWebhook) Execute(ctx context.Context, id uuid.UUID) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	return u.d.run(ctx, actor, write{named: named{id: &id}}, func(ctx context.Context, h held) error {
		return u.d.Store.DeleteWebhook(ctx, h.webhook.ID, u.d.Clock.Now(), actor.UserID)
	})
}
