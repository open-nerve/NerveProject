package bootstrap

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

// webhookWorkspaces is workspace's WorkspaceDirectory as webhook's
// Workspaces (M8 P2b spec §2.10): the same read without a lock and the same
// locks, FOR SHARE, the workspace's id alone, as navigationWorkspaces.
type webhookWorkspaces struct {
	directory workspace.WorkspaceDirectory
}

func (d webhookWorkspaces) WorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w, found, err := d.directory.WorkspaceBySlug(ctx, slug)
	return w.ID, found, err
}

func (d webhookWorkspaces) ShareWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w, found, err := d.directory.ShareWorkspaceBySlug(ctx, slug)
	return w.ID, found, err
}

func (d webhookWorkspaces) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (bool, error) {
	_, found, err := d.directory.ShareWorkspaceByID(ctx, id)
	return found, err
}

// webhookSealer is identity's sealer of webhook.SecretSealerPurpose as
// webhook's Sealer (M8 P2b spec §2.5, §2.10, R7): a webhook's id, its 16
// bytes, is the additional data its secret is sealed with, so that one
// row's sealed secret never opens as another's.
type webhookSealer struct {
	sealer identity.Sealer
}

func (s webhookSealer) Seal(secret []byte, webhookID uuid.UUID) []byte {
	return s.sealer.Seal(secret, webhookID[:])
}

func (s webhookSealer) KeyID() [16]byte {
	return s.sealer.KeyID()
}

// admitter admits a URL as the webhook instance of the outbound client
// does (outbound.Client.Admit).
type admitter interface {
	Admit(ctx context.Context, rawURL string) error
}

// webhookAddresses is the webhook instance of the outbound client as
// webhook's Addresses (M8 P2b spec §2.3, §2.10, R3): an address it refuses
// is webhook.url_not_allowed and a host it cannot resolve
// webhook.url_unresolvable, the module's errors, whose words never say why;
// any other error, the caller's context ended say, is as it is.
type webhookAddresses struct {
	client admitter
}

func (a webhookAddresses) Admit(ctx context.Context, url string) error {
	err := a.client.Admit(ctx, url)
	switch {
	case errors.Is(err, outbound.ErrBlocked):
		return webhookdomain.ErrURLNotAllowed
	case errors.Is(err, outbound.ErrUnresolvable):
		return webhookdomain.ErrURLUnresolvable
	}
	return err
}
