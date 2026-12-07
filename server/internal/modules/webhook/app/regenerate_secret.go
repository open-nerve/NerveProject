package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// RegenerateWebhookSecret gives a webhook a new secret
// (regenerateWebhookSecret).
type RegenerateWebhookSecret struct{ d Deps }

// NewRegenerateWebhookSecret returns the use case over d.
func NewRegenerateWebhookSecret(d Deps) *RegenerateWebhookSecret {
	return &RegenerateWebhookSecret{d: d}
}

// Execute gives the webhook id a new secret (M8 design 3.4, 3.6, M8 P2b
// spec §2.8, R6, R11), through its decision and its locks (Deps.run):
// webhook.not_found for a webhook the caller cannot have, 403 for a role
// the rule refuses, before any lock. Under the locks, at the moment read
// after them, a secret drawn anew is sealed with the webhook's id under
// the sealer's key, so its secret is available again, and the webhook is
// the caller's from now on (domain.Webhook.Regenerated): one off because
// its secret no longer opened is on again. It writes the new secret's
// columns, never the URL or the kinds, and answers the webhook and, this
// once, the secret.
func (u *RegenerateWebhookSecret) Execute(ctx context.Context, id uuid.UUID) (WithSecret, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return WithSecret{}, err
	}
	var out WithSecret
	err = u.d.run(ctx, actor, write{named: named{id: &id}}, func(ctx context.Context, h held) error {
		now := u.d.Clock.Now()
		secret, sealed := u.d.newSecret(h.webhook.ID)
		next := h.webhook.Regenerated(u.d.Sealer.KeyID(), actor.UserID, now)
		if err := u.d.Store.RegenerateSecret(ctx, newSecretOf(next, sealed)); err != nil {
			return err
		}
		out = WithSecret{View: u.d.view(next), Secret: secret}
		return nil
	})
	if err != nil {
		return WithSecret{}, err
	}
	return out, nil
}

// newSecretOf is what a new secret of w, sealed as sealed, writes: its
// secret's columns, its owner, its state and its last change.
func newSecretOf(w domain.Webhook, sealed []byte) NewSecret {
	return NewSecret{ID: w.ID, Sealed: sealed, KeyID: w.SecretKeyID, OwnerID: w.OwnerID, Active: w.Active, DisabledReason: w.DisabledReason,
		ConsecutiveFailures: w.ConsecutiveFailures, FailingSince: w.FailingSince, UpdatedAt: w.UpdatedAt, UpdatedByID: w.UpdatedByID}
}
