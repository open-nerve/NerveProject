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
// identity's sealer, the business clock, the new ids and the Authorizer. Tx runs a
// write's transaction, ReadTx a read's read-only snapshot one. No write
// gate and no credential lock (R11). MaxPerWorkspace is
// webhook.max_per_workspace, the undeleted webhooks a workspace may have
// (M8 P2c spec R23).
type Generations interface {
	WebhookGeneration(context.Context, uuid.UUID) (string, error)
}

type Deps struct {
	Generations     Generations
	DeliveryEnabled bool
	Workspaces      Workspaces
	Store           Store
	HostNames       HostNames
	Addresses       Addresses
	Sealer          Sealer
	Clock           Clock
	NewID           func() uuid.UUID
	Authorizer      shared.Authorizer
	Tx, ReadTx      shared.TxManager
	MaxPerWorkspace int
}

// Workspaces finds a workspace by its slug and locks one, in the
// transaction ctx carries, if any: the workspace module's directory, which
// bootstrap converts. found is false for a workspace that is not there or
// is deleted, also one deleted while the lock waited.
type Workspaces interface {
	// WorkspaceBySlug reads the id of the undeleted workspace slug names,
	// without a lock.
	WorkspaceBySlug(ctx context.Context, slug string) (id uuid.UUID, found bool, err error)
	// LockWorkspaceBySlug reads it locked FOR NO KEY UPDATE until the
	// transaction ends: a creation's lock, which another creation in it
	// waits for (M8 P2c spec R23).
	LockWorkspaceBySlug(ctx context.Context, slug string) (id uuid.UUID, found bool, err error)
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
	// CountWebhooks counts the workspace's webhooks, on or off (M8 P2c
	// spec R23).
	CountWebhooks(ctx context.Context, workspaceID uuid.UUID) (int, error)
	// FindWebhook reads the webhook id without a lock.
	FindWebhook(ctx context.Context, id uuid.UUID) (w domain.Webhook, found bool, err error)
	// LockWebhook reads the webhook id locked FOR UPDATE until the
	// transaction ends: the last lock of its write, after its workspace's.
	LockWebhook(ctx context.Context, id uuid.UUID) (w domain.Webhook, found bool, err error)
	// InsertWebhook stores the new webhook w, its secret sealed as sealed.
	InsertWebhook(ctx context.Context, w domain.Webhook, sealed []byte) error
	// UpdateWebhook writes c's columns of the webhook c.ID: never its
	// sealed secret or its key id.
	UpdateWebhook(ctx context.Context, c Change) error
	// RegenerateSecret writes s's columns of the webhook s.ID: its URL and
	// its kinds stay.
	RegenerateSecret(ctx context.Context, s NewSecret) error
	// DeleteWebhook soft-deletes the webhook id, deleted and last changed
	// at at by by. Its owner stays (M8 design 3.6).
	DeleteWebhook(ctx context.Context, id uuid.UUID, at time.Time, by uuid.UUID) error
}

// Change is what a change of a webhook writes (M8 P2b spec §2.8): its URL,
// its five kinds, whether it is on, why not and its failures and their
// moment (M8 P2d spec §2.3), its owner, and its last change. It has no
// sealed secret and no key id, so a change cannot write them.
type Change struct {
	ID                                          uuid.UUID
	URL                                         string
	Project, Issue, Cycle, Module, IssueComment bool
	Active                                      bool
	DisabledReason                              domain.DisabledReason
	ConsecutiveFailures                         int
	FailingSince                                *time.Time
	OwnerID                                     uuid.UUID
	UpdatedAt                                   time.Time
	UpdatedByID                                 *uuid.UUID
}

// NewSecret is what a new secret of a webhook writes (M8 P2b spec §2.8):
// its sealed secret and the key id it is sealed under, its owner,
// whether it is on, why not and its failures and their moment (M8 P2d
// spec §2.3), and its last change. It has no URL and no kinds.
type NewSecret struct {
	ID                  uuid.UUID
	Sealed              []byte
	KeyID               [16]byte
	OwnerID             uuid.UUID
	Active              bool
	DisabledReason      domain.DisabledReason
	ConsecutiveFailures int
	FailingSince        *time.Time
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
// unavailable. Open, a delivery's (M8 P2c spec §2.10), is the secret
// sealed as sealed for the webhook webhookID, or an error when it does not
// open: sealed under another key, or another webhook's.
type Sealer interface {
	Seal(secret []byte, webhookID uuid.UUID) []byte
	Open(sealed []byte, webhookID uuid.UUID) ([]byte, error)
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

// ActiveHooks reads, in the transaction ctx carries, the webhooks a
// publication's deliveries go to (M8 design 3.1, M8 P2c spec §2.7, M8 P2d
// spec §2.8): the subscriber of the deliveries asks it once per workspace,
// without a lock (R2).
type ActiveHooks interface {
	// ActiveHooks reads the workspace's undeleted webhooks that are on, by
	// the partial index of those, each with its id, its workspace, its
	// five kinds and on: no other field.
	ActiveHooks(ctx context.Context, workspaceID uuid.UUID) ([]domain.Webhook, error)
}

// DeliveryStore is what an attempt of a delivery reads and writes of its
// webhook and of the log, in the transaction ctx carries (M8 P2c spec
// §2.7, §2.10). Its writes of a webhook never write updated_at or
// updated_by_id, which tell an admin's last write (R9).
type DeliveryStore interface {
	// HookForDelivery reads the webhook id, deleted or not, with its secret
	// sealed and its deletion; found is false only when its row is gone,
	// purged, which ends the attempt.
	HookForDelivery(ctx context.Context, id uuid.UUID) (h DeliveryHook, found bool, err error)
	// DisableForOwner turns the undeleted webhook id that is on off for
	// domain.DisabledOwnerNotAdmin only while the fact the attempt judged on
	// stands: it is still owner's. Otherwise it writes nothing, and the next
	// attempt judges again: the attempt read the row without a lock, and an
	// admin may have taken it over since. written tells whether it wrote:
	// not when the fact changed, it is off already or deleted (M8 P2d spec
	// §2.3).
	DisableForOwner(ctx context.Context, id, owner uuid.UUID) (written bool, err error)
	// DisableForSecret is DisableForOwner for
	// domain.DisabledSecretUnavailable, whose fact is that the webhook's
	// secret is still sealed under keyID.
	DisableForSecret(ctx context.Context, id uuid.UUID, keyID [16]byte) (written bool, err error)
	// DisableForBacklog turns the webhook id, while it is on and undeleted,
	// off for domain.DisabledBacklog.
	DisableForBacklog(ctx context.Context, id uuid.UUID) error
	// RecordFailure counts a failed request of the undeleted webhook id at
	// at, on the business clock, in its failures in a row, the first of them
	// keeping its moment (failing_since). Only when final, the delivery's
	// last attempt or one blocked, is the window judged: one on whose first
	// failure was after or more before at is turned off for
	// domain.DisabledFailures; one off already keeps its reason (M8 P2d spec
	// §2.3, R7). One statement: failures at once each count.
	RecordFailure(ctx context.Context, id uuid.UUID, at time.Time, after time.Duration, final bool) error
	// ClearFailures clears the failures in a row of the undeleted webhook
	// id and their moment after a success, writing nothing when it has
	// none.
	ClearFailures(ctx context.Context, id uuid.UUID) error
	// InsertLog stores the log row of a request sent or of a delivery given
	// up. Its foreign key's check holds the webhook's row FOR KEY SHARE until
	// the transaction ends, so it comes before a lock of a pending row.
	InsertLog(ctx context.Context, l DeliveryLog) error
}

// Renderer renders, in the transaction ctx carries, the resource an
// external event is about as reader, a webhook's owner, reads it at the
// attempt (M8 design 3.2, 3.6, M8 P2c spec §2.9, §2.10, R6): the render
// ports of issue, planning and project, which bootstrap dispatches to by
// the resource's kind, without a credential. An attempt gives it the
// module's read-only snapshot (ReadTx), once its recheck has committed.
type Renderer interface {
	Render(ctx context.Context, reader uuid.UUID, r domain.Resource) (shared.Rendering, error)
}

// Poster posts a delivery's body with exactly its headers to a webhook's
// URL (M8 design 3.5, M8 P2c spec §2.4, §2.10): the webhook instance of the
// outbound client, which bootstrap converts. One round trip, no redirect
// followed, within 10 s, its address checked again when it dials. It
// answers what came, the receiver's answer or why there is none.
type Poster interface {
	Post(ctx context.Context, url string, header map[string]string, body []byte) Answer
}

// Answer is what a request sent came back as: the status net/http read, 0
// to 999 as it came, and at most the first 4 KiB of the body; or, with
// neither, the kind of error that left it unanswered.
type Answer struct {
	Status int
	Body   []byte
	Error  ErrorKind
}

// DeliveryLogs reads a webhook's log (M8 design 3.7, M8 P2c spec §2.7,
// §2.11).
type DeliveryLogs interface {
	// ListLogs reads up to limit of the webhook's log rows rendered for
	// owner, newest first and then by id descending, after the row of
	// after when it is not nil. No row rendered for another comes.
	ListLogs(ctx context.Context, webhookID, ownerID uuid.UUID, after *LogCursor, limit int) ([]DeliveryLog, error)
}

// DeliveryHook is a webhook as an attempt reads it (M8 P2c spec §2.7): the
// webhook, its secret sealed, and when it was deleted, nil when it is not.
type DeliveryHook struct {
	domain.Webhook
	Sealed    []byte
	DeletedAt *time.Time
}

// ErrorKind is why a log row has no status (M8 design 3.7): its request
// timed out, its receiver was unreachable, or the outbound client blocked
// its address when it dialed (M8 P2c spec R11); or it is of no request:
// steps of nerve's own failed until it gave the delivery up.
type ErrorKind string

// The four kinds of error, as webhook_logs.error_kind holds them; the
// zero value is none, for a request answered.
const (
	ErrorTimeout     ErrorKind = "timeout"
	ErrorUnreachable ErrorKind = "unreachable"
	ErrorBlocked     ErrorKind = "blocked"
	ErrorInternal    ErrorKind = "internal"
)

// DeliveryLog is a row of the delivery log (M8 design 3.7, M8 P2c spec
// §2.7): one request sent, by its webhook, the owner it was rendered for
// (whose alone it is to read), its delivery, the external event and the
// attempt; the request's URL, headers and body, the body cut and whether it
// was; the receiver's status and the first 4 KiB of its body, normalized
// (domain.LogResponseBody), or the kind of error with neither; how long it
// took; and when, on the business clock. Or, of ErrorInternal, one delivery
// given up: the attempt that never came to be logged, the URL it was for, no
// headers and no body, and GivenUpAfter, how many times nerve tried, 0 on a
// request's row.
type DeliveryLog struct {
	ID, WebhookID, OwnerID, DeliveryID, EventID uuid.UUID
	EventType                                   string
	Attempt                                     int
	RequestURL                                  string
	RequestHeaders                              map[string]string
	RequestBody                                 string
	RequestTruncated                            bool
	ResponseStatus                              *int
	ErrorKind                                   ErrorKind
	GivenUpAfter                                int
	ResponseBody                                *string
	DurationMS                                  int
	CreatedAt                                   time.Time
}

// LogCursor is the place of a log row in its list: its created_at and id,
// the list's order.
type LogCursor struct {
	CreatedAt time.Time
	ID        uuid.UUID
}
