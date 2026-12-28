package app

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A row's attempt in a step of its chain, in P2c's phases (M8 design 3.3, M8 P2d spec §2.7 step 4, M8 P2c spec §2.10):
// the recheck and the head in a short write transaction (tx①); once it has committed, the render as the owner it read
// in a read-only snapshot of its own; the request outside any transaction; the log and the row's end or retry in a
// short write transaction (tx③). No two hold a connection at once, and no request holds one.

// verdict is what a row's recheck (tx①) came to: taken, the head was read, head, so that an error from then on is
// the row's; done, the chain has ended, its token is another's or its webhook's row is gone; poison, the head did not
// read and was ended; deliver, the head goes out to to, as event, if he reads its resource, which the render decides:
// reads, once it has decided that he does.
type verdict struct {
	taken, done, deliver, reads bool
	head                        HeadRow
	poison                      error
	to                          addressee
	event                       domain.External
}

// addressee is what the recheck read of the webhook to deliver to: the owner it renders for, whose the log row is;
// its URL; and its secret, opened, which the step keeps in memory alone.
type addressee struct {
	owner       uuid.UUID
	url, secret string
}

// posting is a request sent: its headers and body, what came back and how long it took on the runtime clock.
type posting struct {
	header   map[string]string
	body     []byte
	answer   Answer
	duration time.Duration
}

// recheck reads the webhook and the chain's head in a short write transaction (tx①, M8 P2d spec §2.7 step 4 a): the
// webhook's row purged is done; a token no longer the webhook's is done; nothing due ends the chain under its fence,
// in this transaction, unless a row came meanwhile (R2), judged by the runtime clock read once the fence's lock is
// held, not by now. A head found is judged (judge).
func (u *Drain) recheck(ctx context.Context, c Chain) (verdict, error) {
	var v verdict
	err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		v = verdict{}
		h, found, err := u.d.Store.HookForDelivery(ctx, c.WebhookID)
		switch {
		case err != nil:
			return err
		case !found:
			v.done = true
			return nil
		}
		now := u.d.RuntimeNow()
		head, state, err := u.d.Store.Head(ctx, c.WebhookID, c.ChainID, now)
		switch {
		case err != nil:
			return err
		case state == HeadStale:
			v.done = true
			return nil
		case state == HeadNone:
			more, _, err := u.d.Store.EndIfIdle(ctx, c.WebhookID, c.ChainID, u.d.RuntimeNow)
			v.done = !more
			return err
		}
		v.taken, v.head = true, head
		return u.judge(ctx, c, h, &v)
	})
	return v, err
}

// judge decides on the head in tx① (M8 design 3.3, 3.6, M8 P2d spec §2.7 step 4 a, R8–R10, R12), sending nothing on
// any end: the webhook deleted ends its rows, its test delivery too; off, those but its test delivery, which goes out
// while it is off; a kind it does not take ends the row. Its owner no longer an admin of its workspace (webhook.write,
// unseen or refused) or its secret not opening turns it off (disabled). A row never tried whose event fell behind by
// webhook.disable_after turns it off for its backlog and ends its rows but its test delivery (R9). A row that does not
// read ends (poison). Else the head goes out to the owner, the URL and the secret opened.
func (u *Drain) judge(ctx context.Context, c Chain, h DeliveryHook, v *verdict) error {
	head := v.head
	switch {
	case h.DeletedAt != nil:
		_, err := u.d.Store.EndDeliveries(ctx, c.WebhookID, true, endBatch)
		return err
	case !head.Ping && !h.Active:
		_, err := u.d.Store.EndDeliveries(ctx, c.WebhookID, false, endBatch)
		return err
	case !head.Ping && !h.Subscribes(head.Resource.Kind):
		return u.d.Store.Finish(ctx, head.ID)
	}
	_, err := u.d.Authorizer.Authorize(ctx, shared.Actor{UserID: h.OwnerID}, domain.ActionWrite, shared.Target{WorkspaceID: h.WorkspaceID})
	switch {
	case errors.Is(err, shared.ErrNotVisible) || errors.Is(err, shared.Forbidden()):
		written, err := u.d.Store.DisableForOwner(ctx, c.WebhookID, h.OwnerID)
		return u.disabled(ctx, c, h, head, written, err)
	case err != nil:
		return err
	}
	secret, err := u.d.Sealer.Open(h.Sealed, h.ID)
	if err != nil {
		written, err := u.d.Store.DisableForSecret(ctx, c.WebhookID, h.SecretKeyID)
		return u.disabled(ctx, c, h, head, written, err)
	}
	if !head.Ping && head.Attempts == 0 && u.behind(head) {
		if err := u.d.Store.DisableForBacklog(ctx, c.WebhookID); err != nil {
			return err
		}
		_, err := u.d.Store.EndDeliveries(ctx, c.WebhookID, false, endBatch)
		return err
	}
	event, err := readEvent(c, head)
	if err != nil {
		v.poison = err
		return u.d.Store.Finish(ctx, head.ID)
	}
	v.deliver, v.to, v.event = true, addressee{owner: h.OwnerID, url: h.URL, secret: string(secret)}, event
	return nil
}

// disabled makes progress once the webhook was to be turned off on the facts the recheck judged on, its owner or its
// secret's key id, which answered written and err: a test delivery at the head ends, as an attempt that sent nothing;
// any other head's rows, the webhook off now, end but the test delivery. Only a disable that did not write while the
// webhook was on, the facts changed since, as when another admin took it over, leaves the rows to be read again.
func (u *Drain) disabled(ctx context.Context, c Chain, h DeliveryHook, head HeadRow, written bool, err error) error {
	switch {
	case err != nil:
		return err
	case !written && h.Active:
		return nil
	case head.Ping:
		return u.d.Store.Finish(ctx, head.ID)
	}
	_, err = u.d.Store.EndDeliveries(ctx, c.WebhookID, false, endBatch)
	return err
}

// behind tells whether head has fallen behind by webhook.disable_after: from its event's moment, or from this
// process's start when that is later, to the business clock's now, so that nerve's own downtime is not counted
// (M8 P2d spec R9).
func (u *Drain) behind(head HeadRow) bool {
	since := head.OccurredAt
	if u.d.StartedAt.After(since) {
		since = u.d.StartedAt
	}
	return u.d.Clock.Now().Sub(since) >= u.d.DisableAfter
}

// readEvent reads head's external event back from the row's facts and the chain's workspace (M8 P2d spec §2.4,
// §2.7 step 4 a, R12): a test delivery's is of no resource, with no changes; any other's type must be in the catalog
// and of its resource's kind, and its changes the shape a change has, no field unknown. Else the row does not read.
func readEvent(c Chain, head HeadRow) (domain.External, error) {
	e := domain.External{ID: head.EventID, Type: head.EventType, OccurredAt: head.OccurredAt, WorkspaceID: c.WorkspaceID, ActorID: head.ActorID,
		Resource: head.Resource}
	if head.Ping {
		return e, nil
	}
	if kind := domain.KindOf(head.EventType); kind == "" || kind != head.Resource.Kind {
		return domain.External{}, fmt.Errorf("an external event of type %q about a %q", head.EventType, head.Resource.Kind)
	}
	changes := json.NewDecoder(bytes.NewReader(head.Changes))
	changes.DisallowUnknownFields()
	if err := changes.Decode(&e.Changes); err != nil {
		return domain.External{}, fmt.Errorf("the changes of an external event of type %q: %w", head.EventType, err)
	}
	return e, nil
}

// render renders the resource of v's event as its owner reads it, in a read-only snapshot of its own (ReadTx), after
// tx① committed (M8 design 3.6's table, M8 P2c spec §2.10 step 4, R6): visible, the JSON its port answered; deleted
// but read, its ids (domain.GoneData); else nothing to deliver, and nothing to log. A test delivery's data is its
// webhook's id (domain.PingData), read by no one and in no transaction. reads tells whether he reads the resource, or
// it is a test delivery, with an error too: false when that was not decided before it.
func (u *Drain) render(ctx context.Context, c Chain, v verdict) (data []byte, reads bool, err error) {
	if v.head.Ping {
		return domain.PingData(c.WebhookID), true, nil
	}
	r := v.event.Resource
	var rendering shared.Rendering
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		rendering, err = u.d.Renderer.Render(ctx, v.to.owner, r)
		return err
	})
	switch {
	case err != nil:
		return nil, rendering.Seen != shared.RenderHidden, err
	case rendering.Seen == shared.RenderVisible:
		return rendering.JSON, true, nil
	case rendering.Seen == shared.RenderGone:
		return domain.GoneData(r, rendering.ProjectID, rendering.IssueID), true, nil
	}
	return nil, false, nil
}

// send posts the envelope of v's event with data, serialized once, so that what is signed, sent and logged are the
// same bytes (M8 design 3.4, M8 P2c spec §2.10 step 5), outside any transaction: with exactly five headers, JSON, the
// release's User-Agent, the external type, the row's id, which each attempt of it shares (X-Nerve-Delivery), and the
// signature of the body at the runtime clock's moment, keyed with the secret. It measures how long the request took.
func (u *Drain) send(ctx context.Context, v verdict, data []byte) (posting, error) {
	body, err := domain.Envelope(v.event, data)
	if err != nil {
		return posting{}, err
	}
	at := u.d.RuntimeNow()
	header := map[string]string{
		"Content-Type":      "application/json",
		"User-Agent":        "Nerve-Webhook/" + u.d.Version,
		"X-Nerve-Event":     v.event.Type,
		"X-Nerve-Delivery":  v.head.ID.String(),
		"X-Nerve-Signature": domain.Sign(v.to.secret, at, body),
	}
	answer := u.d.Poster.Post(ctx, v.to.url, header, body)
	return posting{header: header, body: body, answer: answer, duration: u.d.RuntimeNow().Sub(at)}, nil
}

// record logs the request sent and settles its row in a short write transaction (tx③, M8 P2d spec §2.7 step 4 d,
// R12): it checks the token first; a token no longer the webhook's, the chain reclaimed while the request was in
// flight, logs the request, which was sent, and touches nothing else: stale. The log row is the owner's tx① read and
// rendered for, never read again, its attempt the row's attempts plus one, what came back normalized into its
// columns first, so that no answer fails the transaction. The row and a failure take one moment of the business
// clock, read once.
func (u *Drain) record(ctx context.Context, c Chain, v verdict, s posting) (stale bool, err error) {
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		held, err := u.d.Store.HoldsChain(ctx, c.WebhookID, c.ChainID)
		if err != nil {
			return err
		}
		at := u.d.Clock.Now()
		l := DeliveryLog{ID: u.d.NewID(), WebhookID: c.WebhookID, OwnerID: v.to.owner, DeliveryID: v.head.ID, EventID: v.event.ID,
			EventType: v.event.Type, Attempt: v.head.Attempts + 1, RequestURL: v.to.url, RequestHeaders: s.header, ErrorKind: s.answer.Error,
			DurationMS: int(max(s.duration, 0).Milliseconds()), CreatedAt: at}
		l.RequestBody, l.RequestTruncated = domain.LogRequestBody(s.body)
		if s.answer.Error == "" {
			status, body := s.answer.Status, domain.LogResponseBody(s.answer.Body)
			l.ResponseStatus, l.ResponseBody = &status, &body
		}
		if err := u.d.Store.InsertLog(ctx, l); err != nil {
			return err
		}
		if stale = !held; stale {
			return nil
		}
		return u.settle(ctx, c, v.head, s.answer, at)
	})
	return stale, err
}

// settle ends or reschedules head after its request and counts it, in tx③ (M8 design 3.3, 3.7, M8 P2d spec §2.7 step 4
// d, R7, R10): a 2xx ends the row and clears the webhook's failures; a test delivery ends whatever came back, counting
// and clearing nothing; any other failure counts one at at on the business clock, final, which alone judges the
// window, when the address was blocked or on the row's last attempt: a final failure ends the row, given up; another
// reschedules it after the next of the retry delays, give or take 10%, on the runtime clock (R13).
func (u *Drain) settle(ctx context.Context, c Chain, head HeadRow, a Answer, at time.Time) error {
	attempt := head.Attempts + 1
	succeeded := a.Error == "" && domain.Succeeded(a.Status)
	final := a.Error == ErrorBlocked || attempt >= domain.MaxAttempts(u.d.RetryDelays)
	var err error
	switch {
	case succeeded, head.Ping, final:
		err = u.d.Store.Finish(ctx, head.ID)
	default:
		err = u.d.Store.Reschedule(ctx, head.ID, u.d.RuntimeNow().Add(domain.RetryDelay(u.d.RetryDelays, attempt, drawJitter)))
	}
	switch {
	case err != nil || head.Ping:
		return err
	case succeeded:
		return u.d.Store.ClearFailures(ctx, c.WebhookID)
	}
	return u.d.Store.RecordFailure(ctx, c.WebhookID, at, u.d.DisableAfter, final)
}

// drawJitter draws a retry's jitter in [-1, 1] (domain.RetryDelay).
func drawJitter() float64 { return 2*rand.Float64() - 1 } //nolint:gosec // spreads retries out, keeps no secret
