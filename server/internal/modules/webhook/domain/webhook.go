package domain

import (
	"time"
	"uuid"
)

// DisabledReason is why a webhook is off (M8 design 3.3, 3.6): the zero
// value is none, for one that is on or that an admin turned off.
type DisabledReason string

// The four reasons. The deliveries set them; turning the webhook on clears
// each, and a new secret secret_unavailable (Apply, Regenerated).
const (
	// DisabledFailures: a delivery of it used up its attempts, or was
	// blocked, webhook.disable_after or more after the first of its failed
	// requests in a row, with no success since (M8 P2d spec R7).
	DisabledFailures DisabledReason = "failures"
	// DisabledOwnerNotAdmin: its owner was no longer an active admin of
	// the workspace when it delivered.
	DisabledOwnerNotAdmin DisabledReason = "owner_not_admin"
	// DisabledSecretUnavailable: its secret no longer opens under the
	// instance's signing key.
	DisabledSecretUnavailable DisabledReason = "secret_unavailable"
	// DisabledBacklog: the head of its chain, never tried, fell behind its
	// event by webhook.disable_after (M8 P2d spec R9).
	DisabledBacklog DisabledReason = "backlog"
)

// Webhook is a workspace's webhook as the module stores and answers it (M8
// design 3.6, 4.2, M8 P2b spec §2.6): its normalized URL; its owner, whose
// reads decide what it delivers; the five kinds of events it takes, by
// Plane's names; whether it is on, why not, its failures in a row and the
// moment of the first; the key id of the key its secret is sealed under
// (never the secret); and when and by whom it was created and last changed.
type Webhook struct {
	ID, WorkspaceID uuid.UUID
	URL             string
	OwnerID         uuid.UUID
	Project         bool
	Issue           bool
	Cycle           bool
	Module          bool
	IssueComment    bool
	Active          bool
	DisabledReason  DisabledReason
	// ConsecutiveFailures are its requests that failed in a row, a test
	// delivery's never; FailingSince is when the first of them failed, on
	// the business clock, nil while there is none (M8 P2d spec R7).
	ConsecutiveFailures      int
	FailingSince             *time.Time
	SecretKeyID              [16]byte
	CreatedAt, UpdatedAt     time.Time
	CreatedByID, UpdatedByID *uuid.UUID
}

// Patch is a change of a webhook (updateWebhook's body, M8 P2b spec §2.6):
// each field nil when it is not given. URL is normalized already
// (NormalizeURL).
type Patch struct {
	URL                                         *string
	Project, Issue, Cycle, Module, IssueComment *bool
	Active                                      *bool
}

// Apply is w with each field p gives in its place, and whether that
// changes it (M8 P2b spec §2.6, R5, R6). A field given as it is changes
// nothing, nor does {}: then w and false, which the use case does not
// write, and no one takes it over. A change makes by its owner, the
// owner's own changes leaving it his and another admin's taking it over
// (M8 design 3.6). Turning it on clears its failures, the moment of the
// first (M8 P2d spec §2.3) and the reason it was off; turning it off leaves
// no reason, as an active webhook has none.
func (w Webhook) Apply(p Patch, by uuid.UUID, at time.Time) (Webhook, bool) {
	next := w
	give(&next.URL, p.URL)
	give(&next.Project, p.Project)
	give(&next.Issue, p.Issue)
	give(&next.Cycle, p.Cycle)
	give(&next.Module, p.Module)
	give(&next.IssueComment, p.IssueComment)
	give(&next.Active, p.Active)
	if next == w {
		return w, false
	}
	if next.Active && !w.Active {
		next.ConsecutiveFailures, next.FailingSince, next.DisabledReason = 0, nil, ""
	}
	return next.changedBy(by, at), true
}

// Regenerated is w with a new secret sealed under keyID, which makes by its
// owner (M8 design 3.6). A webhook off for its secret is on again, its
// reason, failures and their moment cleared (M8 design 3.4, M8 P2d spec
// §2.3); one off for another reason, or turned off, stays so (M8 P2b spec
// R6).
func (w Webhook) Regenerated(keyID [16]byte, by uuid.UUID, at time.Time) Webhook {
	next := w
	next.SecretKeyID = keyID
	if w.DisabledReason == DisabledSecretUnavailable {
		next.Active, next.DisabledReason, next.ConsecutiveFailures, next.FailingSince = true, "", 0, nil
	}
	return next.changedBy(by, at)
}

// Subscribes tells whether w takes the events of kind, by its switch of
// that kind (M8 design 3.1); no kind, a test delivery's, by none.
func (w Webhook) Subscribes(kind Kind) bool {
	switch kind {
	case KindProject:
		return w.Project
	case KindIssue:
		return w.Issue
	case KindCycle:
		return w.Cycle
	case KindModule:
		return w.Module
	case KindIssueComment:
		return w.IssueComment
	}
	return false
}

// SecretAvailable tells whether w's secret opens under the sealer whose key
// id is current: the key ids are the same (M8 design 3.4).
func (w Webhook) SecretAvailable(current [16]byte) bool {
	return w.SecretKeyID == current
}

// changedBy is w as by changed it at: his from now on. A takeover leaves
// the reason w is off, which tells why it was turned off and only turning
// it on clears (re-105 m2).
func (w Webhook) changedBy(by uuid.UUID, at time.Time) Webhook {
	w.OwnerID = by
	w.UpdatedAt, w.UpdatedByID = at, &by
	return w
}

// give puts *value in *field when value is given.
func give[T any](field, value *T) {
	if value != nil {
		*field = *value
	}
}
