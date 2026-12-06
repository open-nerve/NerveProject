// Package app holds the webhook module's use cases and the ports they need.
package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Deps are the ports of the webhooks' use cases (M8 P2b spec §2.8), which
// the module root hands over: the workspace module's directory, the store,
// the host names' conversion, the webhook instance of the outbound client,
// identity's sealer, the business clock and the Authorizer. Tx runs a
// write's transaction, ReadTx a read's read-only snapshot one. No write
// gate and no credential lock (R11).
type Deps struct {
	Workspaces Workspaces
	Store      Store
	HostNames  HostNames
	Addresses  Addresses
	Sealer     Sealer
	Clock      Clock
	Authorizer shared.Authorizer
	Tx, ReadTx shared.TxManager
}

// Workspaces finds a workspace by its slug and locks one, in the
// transaction ctx carries, if any: the workspace module's directory, which
// bootstrap converts. found is false for a workspace that is not there or
// is deleted, also one deleted while the lock waited.
type Workspaces interface {
	// WorkspaceBySlug reads the id of the undeleted workspace slug names,
	// without a lock.
	WorkspaceBySlug(ctx context.Context, slug string) (id uuid.UUID, found bool, err error)
	// ShareWorkspaceBySlug reads it locked FOR SHARE until the transaction
	// ends: a creation's lock.
	ShareWorkspaceBySlug(ctx context.Context, slug string) (id uuid.UUID, found bool, err error)
	// ShareWorkspaceByID locks the undeleted workspace id FOR SHARE until
	// the transaction ends: the first lock of a write of a webhook, before
	// the webhook's.
	ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (found bool, err error)
}

// Store reads and writes the webhooks, in the transaction ctx carries or on
// the pool (M8 P2b spec §2.8, §2.9). It answers only undeleted webhooks,
// and never a sealed secret: no read can answer one. found is false for a
// webhook that is not there or is deleted, also one deleted while
// LockWebhook waited. Each write writes only the columns it lists; one
// that would give the workspace two undeleted webhooks of the same URL is
// domain.ErrURLTaken, by the partial unique index (R11).
type Store interface {
	// ListWebhooks lists the workspace's webhooks without a lock, the
	// newest created first, then by id descending.
	ListWebhooks(ctx context.Context, workspaceID uuid.UUID) ([]domain.Webhook, error)
	// FindWebhook reads the webhook id without a lock.
	FindWebhook(ctx context.Context, id uuid.UUID) (w domain.Webhook, found bool, err error)
	// LockWebhook reads the webhook id locked FOR UPDATE until the
	// transaction ends: the last lock of its write, after its workspace's.
	LockWebhook(ctx context.Context, id uuid.UUID) (w domain.Webhook, found bool, err error)
	// InsertWebhook stores the new webhook w, its secret sealed as sealed.
	InsertWebhook(ctx context.Context, w domain.Webhook, sealed []byte) error
	// UpdateWebhook writes c's columns of the webhook c.ID: never its
	// sealed secret or its key id (re-105 I4).
	UpdateWebhook(ctx context.Context, c Change) error
	// RegenerateSecret writes s's columns of the webhook s.ID: its URL and
	// its kinds stay.
	RegenerateSecret(ctx context.Context, s NewSecret) error
	// DeleteWebhook soft-deletes the webhook id, deleted and last changed
	// at at by by. Its owner stays (M8 design 3.6).
	DeleteWebhook(ctx context.Context, id uuid.UUID, at time.Time, by uuid.UUID) error
}

// Change is what a change of a webhook writes (M8 P2b spec §2.8, re-105
// I4): its URL, its five kinds, whether it is on, why not and its
// failures, its owner, and its last change. It has no sealed secret and no
// key id, so a change cannot write them.
type Change struct {
	ID                                          uuid.UUID
	URL                                         string
	Project, Issue, Cycle, Module, IssueComment bool
	Active                                      bool
	DisabledReason                              domain.DisabledReason
	ConsecutiveFailures                         int
	OwnerID                                     uuid.UUID
	UpdatedAt                                   time.Time
	UpdatedByID                                 *uuid.UUID
}

// NewSecret is what a new secret of a webhook writes (M8 P2b spec §2.8,
// re-105 I4): its sealed secret and the key id it is sealed under, its
// owner, whether it is on, why not and its failures, and its last change.
// It has no URL and no kinds.
type NewSecret struct {
	ID                  uuid.UUID
	Sealed              []byte
	KeyID               [16]byte
	OwnerID             uuid.UUID
	Active              bool
	DisabledReason      domain.DisabledReason
	ConsecutiveFailures int
	UpdatedAt           time.Time
	UpdatedByID         *uuid.UUID
}

// HostNames converts a URL's host name to the lower-case ASCII a webhook
// stores, its Unicode labels in punycode, or refuses it (IDNA, M8 P2b spec
// R4): the module's adapter/idna, which the module root wires. It is
// domain.NormalizeURL's asciiHost.
type HostNames interface {
	ASCII(host string) (string, error)
}

// Addresses admits a webhook's URL, as it is stored, before a creation or a
// change stores it (M8 design 3.5, M8 P2b spec §2.3): the webhook instance
// of the outbound client, which resolves its host and checks every address
// it has, dialing none. bootstrap converts its refusals to
// domain.ErrURLNotAllowed and domain.ErrURLUnresolvable; any other error,
// the caller's context ended say, is as it is.
type Addresses interface {
	Admit(ctx context.Context, url string) error
}

// Sealer seals a webhook's secret under the key derived from the
// instance's signing key for webhook secrets (M8 design 3.4, M8 P2b spec
// §2.5, R7): identity's sealer, which bootstrap converts. The webhook's id
// is the additional data, so one row's sealed secret never opens as
// another's. KeyID is the key's id, which a row stores beside its sealed
// secret: a row whose key id is not the sealer's has its secret
// unavailable. P2c's delivery adds Open.
type Sealer interface {
	Seal(secret []byte, webhookID uuid.UUID) []byte
	KeyID() [16]byte
}

// Clock reads the business moment a write stamps, once, after its last
// lock: bootstrap hands over the business clock.
type Clock interface {
	Now() time.Time
}

// ForgetStore deletes a deleted workspace's webhooks (M8 P2b spec §2.7,
// R12).
type ForgetStore interface {
	// ForgetWorkspace soft-deletes the undeleted webhooks of the workspace
	// workspaceID at at by by, in the transaction the context carries.
	ForgetWorkspace(ctx context.Context, workspaceID uuid.UUID, at time.Time, by uuid.UUID) error
}
