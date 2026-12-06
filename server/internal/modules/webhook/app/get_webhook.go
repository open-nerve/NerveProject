package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// GetWebhook reads a webhook by its id (getWebhook).
type GetWebhook struct{ d Deps }

// NewGetWebhook returns the use case over d.
func NewGetWebhook(d Deps) *GetWebhook { return &GetWebhook{d: d} }

// Execute reads the webhook id, with whether its secret is available and
// without its secret (M8 P2b spec §2.8): in one read-only snapshot
// transaction, the webhook read without a lock and webhook.read decided on
// its workspace (Deps.read). Every webhook it cannot answer is
// webhook.not_found: one that is not there or is deleted, and one of a
// workspace the caller does not see; a role the rule refuses is the
// Authorizer's shared.Forbidden.
func (u *GetWebhook) Execute(ctx context.Context, id uuid.UUID) (View, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return View{}, err
	}
	var out View
	err = u.d.read(ctx, actor, named{id: &id}, func(_ context.Context, h held) error {
		out = u.d.view(h.webhook)
		return nil
	})
	if err != nil {
		return View{}, err
	}
	return out, nil
}
