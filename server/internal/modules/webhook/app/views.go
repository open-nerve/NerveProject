package app

import (
	"crypto/rand"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// View is a webhook as a read and a change answer it (M8 P2b spec §2.8,
// R15): the webhook and whether its secret opens under the instance's key
// now. It has no secret, so no read can answer one.
type View struct {
	domain.Webhook
	SecretAvailable bool
}

// WithSecret is a webhook as its creation and a new secret answer it: its
// view and its secret, the one time it is shown (M8 design 3.4).
type WithSecret struct {
	View
	Secret string
}

// DeliveryPage is a page of a webhook's delivery log (listWebhookDeliveries,
// M8 P2c spec §2.11): the caller's rows, newest first, and the cursor of
// the next page, "" on the last.
type DeliveryPage struct {
	Logs       []DeliveryLog
	NextCursor string
}

// view is w as answered: its secret available when its key id is the
// sealer's now (M8 design 3.4), which a new signing key changes.
func (d Deps) view(w domain.Webhook) View {
	return View{Webhook: w, SecretAvailable: w.SecretAvailable(d.Sealer.KeyID())}
}

// newSecret draws a new secret for the webhook id from crypto/rand and
// seals the whole string's bytes, the key P2c signs its deliveries with
// (M8 design 3.4), with id as the additional data, so it opens as no other
// row's. It answers the secret, to show once, and its sealed form, to
// store.
func (d Deps) newSecret(id uuid.UUID) (string, []byte) {
	var s domain.Secret
	_, _ = rand.Read(s[:]) // never fails since Go 1.24
	secret := s.String()
	return secret, d.Sealer.Seal([]byte(secret), id)
}
