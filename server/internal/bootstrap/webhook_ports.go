package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	webhookapp "github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

// webhookWorkspaces is workspace's WorkspaceDirectory and WorkspaceLocks as
// webhook's Workspaces (M8 P2b spec §2.10, M8 P2c spec R23): the same read
// without a lock and the same lock by id, FOR SHARE, the workspace's id
// alone, as navigationWorkspaces; and a creation's lock by slug, FOR NO KEY
// UPDATE, which another creation waits for.
type webhookWorkspaces struct {
	directory workspace.WorkspaceDirectory
	locks     workspace.WorkspaceLocks
}

func (d webhookWorkspaces) WorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w, found, err := d.directory.WorkspaceBySlug(ctx, slug)
	return w.ID, found, err
}

func (d webhookWorkspaces) LockWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	return d.locks.LockWorkspaceBySlug(ctx, slug)
}

func (d webhookWorkspaces) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (bool, error) {
	_, found, err := d.directory.ShareWorkspaceByID(ctx, id)
	return found, err
}

// webhookSealer is identity's sealer of webhook.SecretSealerPurpose as
// webhook's Sealer (M8 P2b spec §2.5, §2.10, R7): a webhook's id, its 16
// bytes, is the additional data its secret is sealed with and opened with
// (a delivery's, M8 P2c spec §2.10), so that one row's sealed secret never
// opens as another's.
type webhookSealer struct {
	sealer identity.Sealer
}

func (s webhookSealer) Seal(secret []byte, webhookID uuid.UUID) []byte {
	return s.sealer.Seal(secret, webhookID[:])
}

func (s webhookSealer) Open(sealed []byte, webhookID uuid.UUID) ([]byte, error) {
	return s.sealer.Open(sealed, webhookID[:])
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

// poster posts as the webhook instance of the outbound client does
// (outbound.Client.Post).
type poster interface {
	Post(ctx context.Context, rawURL string, header http.Header, body []byte) (outbound.PostResult, error)
}

// webhookPoster is the webhook instance of the outbound client, never the
// link preview's, as webhook's Poster (M8 P2c spec §2.4, §2.10): exactly
// the delivery's headers and body, and what came back, the status and the
// body as they came; an address blocked when dialed as blocked, a timeout
// as timeout, and any other failure as unreachable, which outbound's other
// errors are (its classify).
type webhookPoster struct {
	client poster
}

func (p webhookPoster) Post(ctx context.Context, url string, header map[string]string, body []byte) webhookapp.Answer {
	h := make(http.Header, len(header))
	for name, value := range header {
		h.Set(name, value)
	}
	result, err := p.client.Post(ctx, url, h, body)
	switch {
	case err == nil:
		return webhookapp.Answer{Status: result.StatusCode, Body: result.Body}
	case errors.Is(err, outbound.ErrBlocked):
		return webhookapp.Answer{Error: webhookapp.ErrorBlocked}
	case errors.Is(err, outbound.ErrTimeout):
		return webhookapp.Answer{Error: webhookapp.ErrorTimeout}
	}
	return webhookapp.Answer{Error: webhookapp.ErrorUnreachable}
}
