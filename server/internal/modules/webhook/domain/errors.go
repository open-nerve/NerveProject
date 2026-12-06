package domain

import "github.com/open-nerve/NerveProject/server/internal/shared"

// The webhook module's errors (M8 design 5, M8 P2b spec §2.6, R3). A URL
// that is missing or too long is a validation_failed on url instead
// (NormalizeURL).
var (
	// ErrWorkspaceNotFound answers, all with this one value, a list or a
	// creation whose workspace does not exist, is deleted, or is one the
	// caller does not see. Its answer never tells which.
	ErrWorkspaceNotFound = shared.NewError(shared.KindNotFound, "workspace.not_found", "The workspace does not exist, or you are not a member of it.")
	// ErrNotFound answers, all with this one value, every webhook a call
	// by its id cannot answer: one that does not exist, a deleted one, and
	// one of a workspace the caller does not see or that is deleted. Its
	// answer never tells which.
	ErrNotFound = shared.NewError(shared.KindNotFound, "webhook.not_found", "The webhook does not exist, or you cannot see it.")
	// ErrURLTaken answers a creation, or a change of the URL, to a URL
	// another undeleted webhook of the workspace has, once normalized.
	ErrURLTaken = shared.NewError(shared.KindConflict, "webhook.url_taken", "Another webhook of this workspace has this URL.")
	// ErrURLNotAllowed answers a URL whose syntax NormalizeURL refuses, or
	// one with an address the instance does not post to. Its words never
	// tell which, nor why (M8 design 3.5).
	ErrURLNotAllowed = shared.NewError(shared.KindInvalid, "webhook.url_not_allowed", "This URL cannot be used for a webhook.")
	// ErrURLUnresolvable answers a URL whose host name resolves to nothing
	// or not in time, so that a misspelt name shows (M8 design 3.5).
	ErrURLUnresolvable = shared.NewError(shared.KindInvalid, "webhook.url_unresolvable", "The URL's host name could not be resolved.")
	// ErrDeliveryDisabled answers a test delivery while the instance's
	// deliveries are off (webhook.delivery_enabled, M8 design 3.3, 3.7).
	ErrDeliveryDisabled = shared.NewError(shared.KindConflict, "webhook.delivery_disabled", "Webhook deliveries are turned off on this instance.")
	// ErrLimitReached answers a creation in a workspace that has as many
	// undeleted webhooks as webhook.max_per_workspace lets it have, those
	// turned off too (M8 P2c spec R23).
	ErrLimitReached = shared.NewError(shared.KindConflict, "webhook.limit_reached", "This workspace has as many webhooks as it may have.")
)
