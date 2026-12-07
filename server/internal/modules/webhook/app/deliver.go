package app

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Attempt is an attempt of a delivery as its job gives it (M8 P2c spec
// §2.10): the delivery; the job's attempt, from 1, which its log row
// records; and the job row's attempts, which the config gave when it was
// enqueued. The attempt is the last when Number reaches MaxAttempts, as
// River judges it, whatever webhook.retry_delays says now (re-106 m3).
// A test delivery's, its event of type domain.TypePing, is its one
// attempt (§2.11).
type Attempt struct {
	Delivery
	Number, MaxAttempts int
}

// ping tells whether a is a test delivery's attempt (M8 design 3.7, M8 P2c
// spec §2.11, R13): of a webhook on or off, whatever kinds it takes; its
// data the webhook's id, rendered for no one; counting nothing.
func (a Attempt) ping() bool { return a.Event.Type == domain.TypePing }

// Outcome is how an attempt ended, which the worker tells River.
type Outcome int

// The four outcomes.
const (
	// Ended: the delivery is done, delivered, or ended without a request;
	// River completes its job.
	Ended Outcome = iota
	// Later: its webhook's place, or its workspace's last, is taken. It is
	// no attempt: River snoozes its job, backing off (M8 P2c spec R12).
	Later
	// Retry: the request failed, or the attempt itself did; River tries it
	// again after the next delay, and discards it after its last attempt.
	Retry
	// Stop: its address was blocked when dialed (M8 P2c spec R11); River
	// cancels its job.
	Stop
)

// DeliverDeps are an attempt's ports and settings (M8 P2c spec §2.10): the
// store, the Authorizer, the sealer, the render ports and the webhook
// instance of the outbound client; the limiter of the deliveries in flight;
// the webhook module's transactions, Tx the writes', READ COMMITTED, that
// the recheck and the log run in, ReadTx the reads' read-only snapshots,
// REPEATABLE READ, that the render runs in (R6, R10); the business clock a
// log row's moment and a failure's are read on and the runtime clock the
// signature's t and the request's duration are (R17, M8 P2d spec R13); the
// log rows' ids; and webhook.delivery_enabled, webhook.disable_after, the
// window of a webhook's failures (M8 P2d spec R7), and the release's
// version, which the User-Agent names.
type DeliverDeps struct {
	Store        DeliveryStore
	Authorizer   shared.Authorizer
	Sealer       Sealer
	Renderer     Renderer
	Poster       Poster
	Limiter      *Limiter
	Tx, ReadTx   shared.TxManager
	Clock        Clock
	RuntimeNow   func() time.Time
	NewID        func() uuid.UUID
	Enabled      bool
	DisableAfter time.Duration
	Version      string
}

// Deliver is an attempt of a delivery (M8 design 3.3, 3.4, 3.6, 3.7, M8 P2c
// spec §2.10, R10–R12).
type Deliver struct{ d DeliverDeps }

// NewDeliver returns the attempts over d.
func NewDeliver(d DeliverDeps) *Deliver { return &Deliver{d: d} }

// target is what the recheck read of a webhook to deliver to: the owner it
// renders for, whose the log row is; its URL; and its secret, opened.
type target struct {
	owner  uuid.UUID
	url    string
	secret string
}

// sending is a request sent: its headers and body, what came back and how
// long it took.
type sending struct {
	header   map[string]string
	body     []byte
	answer   Answer
	duration time.Duration
}

// Execute makes attempt a. With deliveries off (webhook.delivery_enabled)
// it ends, reading, sending, logging and counting nothing. Otherwise it
// takes its webhook's place and one of its workspace's, or answers Later
// before it reads anything, and gives them back however it ends. Then, in
// turn, each phase begun after the one before has ended, so that no two
// hold a connection at once and no request holds one: the recheck, a short
// write transaction; the render as the owner the recheck read, in a
// read-only snapshot of its own; the request, outside any transaction; and
// a short write transaction that logs the request and counts (recheck,
// render, send, record). A test delivery's attempt runs the same way, but
// for what ping says.
func (u *Deliver) Execute(ctx context.Context, a Attempt) (Outcome, error) {
	if !u.d.Enabled {
		return Ended, nil
	}
	release, ok := u.d.Limiter.Take(a.WebhookID, a.Event.WorkspaceID)
	if !ok {
		return Later, nil
	}
	defer release()
	to, ok, err := u.recheck(ctx, a)
	if err != nil || !ok {
		return ended(err)
	}
	data, ok, err := u.render(ctx, to.owner, a)
	if err != nil || !ok {
		return ended(err)
	}
	sent, err := u.send(ctx, a, to, data)
	if err != nil {
		return Retry, err
	}
	return u.record(ctx, a, to, sent)
}

// ended is how an attempt that sent nothing ends: Ended, unless it failed.
func ended(err error) (Outcome, error) {
	if err != nil {
		return Retry, err
	}
	return Ended, nil
}

// recheck reads the webhook again in a short write transaction (M8 design
// 3.3, M8 P2c spec §2.10 step 3) and tells whether to deliver to it: not
// when its row is gone or it is deleted; nor, but for a test delivery, when
// it is off or does not take the event's kind (§2.11). Nor when its owner
// is no longer an admin of its workspace
// (webhook.write, whatever he sees: unseen or refused), or its secret does
// not open: each turns it off, for owner_not_admin or secret_unavailable,
// only while the owner or the key id it judged on stands (re-106 m5).
// Otherwise its owner, its URL and its secret opened, which the attempt
// keeps in memory alone.
func (u *Deliver) recheck(ctx context.Context, a Attempt) (target, bool, error) {
	var to target
	var deliver bool
	err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		h, found, err := u.d.Store.HookForDelivery(ctx, a.WebhookID)
		if err != nil || !found || h.DeletedAt != nil || (!a.ping() && (!h.Active || !h.Subscribes(a.Event.Resource.Kind))) {
			return err
		}
		_, err = u.d.Authorizer.Authorize(ctx, shared.Actor{UserID: h.OwnerID}, domain.ActionWrite, shared.Target{WorkspaceID: h.WorkspaceID})
		switch {
		case errors.Is(err, shared.ErrNotVisible) || errors.Is(err, shared.Forbidden()):
			_, err := u.d.Store.Disable(ctx, h.ID, domain.DisabledOwnerNotAdmin, h.OwnerID, h.SecretKeyID)
			return err
		case err != nil:
			return err
		}
		secret, err := u.d.Sealer.Open(h.Sealed, h.ID)
		if err != nil {
			_, err := u.d.Store.Disable(ctx, h.ID, domain.DisabledSecretUnavailable, h.OwnerID, h.SecretKeyID)
			return err
		}
		to, deliver = target{owner: h.OwnerID, url: h.URL, secret: string(secret)}, true
		return nil
	})
	return to, deliver, err
}

// render renders the resource of a's event as owner reads it, in a
// read-only snapshot of its own (ReadTx), which its reads, the row, the
// decision and the full read, all see (M8 design 3.6's table, M8 P2c spec
// §2.10 step 4, R6): visible, the JSON its port answered; deleted but read,
// its ids (domain.GoneData); else nothing to deliver, and nothing to log.
// A test delivery's data is its webhook's id (domain.PingData), read by
// no one and in no transaction.
func (u *Deliver) render(ctx context.Context, owner uuid.UUID, a Attempt) ([]byte, bool, error) {
	if a.ping() {
		return domain.PingData(a.WebhookID), true, nil
	}
	r := a.Event.Resource
	var rendering shared.Rendering
	err := u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		rendering, err = u.d.Renderer.Render(ctx, owner, r)
		return err
	})
	switch {
	case err != nil:
		return nil, false, err
	case rendering.Seen == shared.RenderVisible:
		return rendering.JSON, true, nil
	case rendering.Seen == shared.RenderGone:
		return domain.GoneData(r, rendering.ProjectID, rendering.IssueID), true, nil
	}
	return nil, false, nil
}

// send posts the envelope of a's event with data, serialized once, so that
// what is signed, sent and logged are the same bytes (M8 design 3.4, M8 P2c
// spec §2.10 step 5): with exactly five headers, JSON, the release's
// User-Agent, the external type, the delivery's id, which each attempt
// shares, and the signature of the body at the runtime clock's moment,
// keyed with the secret.
func (u *Deliver) send(ctx context.Context, a Attempt, to target, data []byte) (sending, error) {
	body, err := domain.Envelope(a.Event, data)
	if err != nil {
		return sending{}, err
	}
	at := u.d.RuntimeNow()
	header := map[string]string{
		"Content-Type":      "application/json",
		"User-Agent":        "Nerve-Webhook/" + u.d.Version,
		"X-Nerve-Event":     a.Event.Type,
		"X-Nerve-Delivery":  a.ID.String(),
		"X-Nerve-Signature": domain.Sign(to.secret, at, body),
	}
	answer := u.d.Poster.Post(ctx, to.url, header, body)
	return sending{header: header, body: body, answer: answer, duration: u.d.RuntimeNow().Sub(at)}, nil
}

// record logs the request sent and counts, in a short write transaction
// (M8 design 3.3, 3.7, M8 P2c spec §2.10 step 6, R11): the row is the
// owner's the recheck read and rendered for, never read again, so that one
// who took the webhook over while the request was in flight reads neither
// (re-106 I1); what came back is normalized into the columns first, so that
// no answer fails the transaction (re-106 I3). A 2xx ends; an address
// blocked when dialed stops; any other answer fails (count). The row and a
// failure take one moment of the business clock.
func (u *Deliver) record(ctx context.Context, a Attempt, to target, s sending) (Outcome, error) {
	outcome, failure := Ended, error(nil)
	err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		at := u.d.Clock.Now()
		l := DeliveryLog{ID: u.d.NewID(), WebhookID: a.WebhookID, OwnerID: to.owner, DeliveryID: a.ID, EventID: a.Event.ID,
			EventType: a.Event.Type, Attempt: a.Number, RequestURL: to.url, RequestHeaders: s.header, ErrorKind: s.answer.Error,
			DurationMS: int(max(s.duration, 0).Milliseconds()), CreatedAt: at}
		l.RequestBody, l.RequestTruncated = domain.LogRequestBody(s.body)
		if s.answer.Error == "" {
			status, body := s.answer.Status, domain.LogResponseBody(s.answer.Body)
			l.ResponseStatus, l.ResponseBody = &status, &body
		}
		if err := u.d.Store.InsertLog(ctx, l); err != nil {
			return err
		}
		succeeded := s.answer.Error == "" && domain.Succeeded(s.answer.Status)
		switch {
		case succeeded:
		case s.answer.Error == ErrorBlocked:
			outcome, failure = Stop, fmt.Errorf("webhook %s: delivery %s: its address was blocked when dialed", a.WebhookID, a.ID)
		case s.answer.Error != "":
			outcome, failure = Retry, fmt.Errorf("webhook %s: delivery %s: %s", a.WebhookID, a.ID, s.answer.Error)
		default:
			outcome, failure = Retry, fmt.Errorf("webhook %s: delivery %s: answered %d", a.WebhookID, a.ID, s.answer.Status)
		}
		return u.count(ctx, a, at, succeeded, outcome == Stop)
	})
	if err != nil {
		return Retry, err
	}
	return outcome, failure
}

// count counts how a's request ended in its webhook's failures in a row, in
// the transaction ctx carries, at at on the business clock (M8 P2d spec
// §2.3, R7, R13): a success clears them; every failure counts one, final,
// which alone judges the window, when its address was blocked or on the
// job's last attempt (re-107 I5). A test delivery counts nothing, a success
// or a failure, though its one attempt is its last (M8 design 3.7, M8 P2c
// spec §2.11).
func (u *Deliver) count(ctx context.Context, a Attempt, at time.Time, succeeded, blocked bool) error {
	switch {
	case a.ping():
		return nil
	case succeeded:
		return u.d.Store.ClearFailures(ctx, a.WebhookID)
	}
	return u.d.Store.RecordFailure(ctx, a.WebhookID, at, u.d.DisableAfter, blocked || a.Number >= a.MaxAttempts)
}
