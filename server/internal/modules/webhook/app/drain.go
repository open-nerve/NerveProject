package app

import (
	"context"
	"fmt"
	"log/slog"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The drain's bounds (M8 P2d spec §2.7, R8, R12): a step ends at most endBatch of a chain's rows at once; a row's
// stepErrorLimit-th error of a step ends it with a log row, or, while the log row cannot be written, a later one,
// the unloggedLimit-th without it; after an error a row waits 2^errors seconds, at most stepBackoffCap.
const (
	endBatch       = 1000
	stepErrorLimit = 10
	unloggedLimit  = stepErrorLimit + 3
	stepBackoffCap = time.Minute
)

// DrainOutcome is how a step of a chain ended, which its job's worker tells River (M8 P2d spec §2.7, §2.8).
type DrainOutcome int

// The four outcomes. With an error, the step's outcome is none: the worker hands the error to River.
const (
	// DrainMore: the chain goes on; its job snoozes for no time, behind the chains due before it (R3).
	DrainMore DrainOutcome = iota + 1
	// DrainLaterWorkspace: the workspace's chains in flight are at their cap; its job snoozes about a second (R5).
	DrainLaterWorkspace
	// DrainLaterSlow: the slow chains in flight are at their cap; its job snoozes about 30 seconds (R5).
	DrainLaterSlow
	// DrainDone: the chain has ended, or its token is no longer the webhook's; its job completes (R2, R12).
	DrainDone
)

// DrainDeps are a step's ports and settings (M8 P2d spec §2.7): the store; the Authorizer, the sealer, the render
// ports and the webhook instance of the outbound client, as a delivery's attempt has them (M8 P2c spec §2.10); the
// slots of the chains in flight; the module's transactions, Tx the writes', READ COMMITTED, that the recheck, the log
// and a fence run in, ReadTx the reads' read-only snapshots, REPEATABLE READ, that the render runs in; the business
// clock and the runtime one (R13); the log rows' ids; webhook.delivery_enabled, webhook.retry_delays,
// webhook.disable_after and the release's version; the slice, how long a step goes on from its slot (R3), and how long
// an attempt takes to be slow (R5); the business moment this process started at (R9); and where it logs.
type DrainDeps struct {
	Store              DrainStore
	Authorizer         shared.Authorizer
	Sealer             Sealer
	Renderer           Renderer
	Poster             Poster
	Slots              WorkspaceSlots
	Tx, ReadTx         shared.TxManager
	Clock              Clock
	RuntimeNow         func() time.Time
	NewID              func() uuid.UUID
	Enabled            bool
	RetryDelays        []time.Duration
	DisableAfter       time.Duration
	Version            string
	Slice, SlowAttempt time.Duration
	StartedAt          time.Time
	Logger             *slog.Logger
}

// Drain is a step of a webhook's chain of pending deliveries (M8 design 3.3, M8 P2d spec §2.7, R2–R5, R7–R13): the
// attempts of its rows, one after another, for a slice.
type Drain struct{ d DrainDeps }

// NewDrain returns the steps over d.
func NewDrain(d DrainDeps) *Drain { return &Drain{d: d} }

// pass is how a row's turn in a slice ended (M8 P2d spec §2.7 step 4): done, the chain has ended or its token is no
// longer the webhook's; yield, a step's error was recorded on the row; sent, the request it sent, nil for none. Else
// the step goes on to the next row while its slice lasts.
type pass struct {
	done, yield bool
	sent        *posting
}

// Work makes a step of the chain chainID of the webhook webhookID, of the workspace workspaceID (M8 P2d spec §2.7).
// It beats first: a token no longer the webhook's is DrainDone, nothing read, nothing sent. With deliveries off it
// ends the chain's rows unread (drop). Otherwise it takes a slot, or answers DrainLaterWorkspace or DrainLaterSlow
// before it reads anything, and gives it back however it ends, telling whether the slice ended on a slow attempt;
// then it makes the slice.
func (u *Drain) Work(ctx context.Context, webhookID, workspaceID, chainID uuid.UUID) (DrainOutcome, error) {
	c := Chain{WebhookID: webhookID, WorkspaceID: workspaceID, ChainID: chainID}
	held, err := u.d.Store.Beat(ctx, webhookID, chainID, u.d.RuntimeNow())
	switch {
	case err != nil:
		return 0, err
	case !held:
		return DrainDone, nil
	case !u.d.Enabled:
		return u.drop(ctx, c)
	}
	release, refusal := u.d.Slots.Take(workspaceID, webhookID)
	switch refusal {
	case NotRefused:
	case RefusedWorkspace:
		return DrainLaterWorkspace, nil
	case RefusedSlow:
		return DrainLaterSlow, nil
	default:
		return 0, fmt.Errorf("the chain of webhook %s got no slot, for a reason %d the drain does not know", webhookID, refusal)
	}
	var slow bool
	defer func() { release(slow) }()
	return u.slice(ctx, c, &slow)
}

// drop ends the chain's rows with deliveries off (M8 P2d spec §2.7 step 2, R11): a batch of them, its test delivery
// too, on the pool; a full batch answers DrainMore, a short one ends the chain under its fence.
func (u *Drain) drop(ctx context.Context, c Chain) (DrainOutcome, error) {
	n, err := u.d.Store.EndDeliveries(ctx, c.WebhookID, true, endBatch)
	switch {
	case err != nil:
		return 0, err
	case n == endBatch:
		return DrainMore, nil
	}
	var more bool
	if err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		more, _, err = u.d.Store.EndIfIdle(ctx, c.WebhookID, c.ChainID, u.d.RuntimeNow)
		return err
	}); err != nil {
		return 0, err
	}
	if more {
		return DrainMore, nil
	}
	return DrainDone, nil
}

// slice turns the chain's rows one after another for at most Slice on the runtime clock (M8 P2d spec §2.7 step 4,
// R3): before each turn back to the next row, those that sent nothing too, it looks whether the slice is used up, and
// answers DrainMore then. An attempt of SlowAttempt or more yields at once, and slow tells the slot so (R5); a fast
// one, failed or not, goes on to the next row, the failed one rescheduled. The first row is always turned: each step
// makes progress.
func (u *Drain) slice(ctx context.Context, c Chain, slow *bool) (DrainOutcome, error) {
	until := u.d.RuntimeNow().Add(u.d.Slice)
	for {
		p, err := u.turn(ctx, c)
		if p.sent != nil {
			*slow = p.sent.duration >= u.d.SlowAttempt
		}
		switch {
		case err != nil:
			return 0, err
		case p.done:
			return DrainDone, nil
		case p.yield || *slow:
			return DrainMore, nil
		case !u.d.RuntimeNow().Before(until):
			return DrainMore, nil
		}
	}
}

// turn is a row's turn (M8 P2d spec §2.7 step 4, R12): the recheck and the head (tx①), committed; the render in a
// read-only snapshot of its own; the request outside any transaction; the log and the row's end or retry (tx③). An
// error before the head was taken is the caller's; any after it is the row's (stepFailed).
func (u *Drain) turn(ctx context.Context, c Chain) (pass, error) {
	v, err := u.recheck(ctx, c)
	switch {
	case err != nil && !v.taken:
		return pass{}, err
	case err != nil:
		return u.stepFailed(ctx, c, v.head, err, nil)
	case v.poison != nil:
		u.d.Logger.ErrorContext(ctx, "webhook delivery ended: its pending row does not read", "webhook", c.WebhookID, "delivery", v.head.ID,
			"error", v.poison)
		return pass{}, nil //nolint:nilerr // logged above; the row is ended, and the chain goes on
	case v.done || !v.deliver:
		return pass{done: v.done}, nil
	}
	data, deliver, err := u.render(ctx, c, v)
	switch {
	case err != nil:
		return u.stepFailed(ctx, c, v.head, err, nil)
	case !deliver:
		if err := u.d.Store.Finish(ctx, v.head.ID); err != nil {
			return u.stepFailed(ctx, c, v.head, err, nil)
		}
		return pass{}, nil
	}
	s, err := u.send(ctx, v, data)
	if err != nil {
		return u.stepFailed(ctx, c, v.head, err, nil)
	}
	stale, err := u.record(ctx, c, v, s)
	if err != nil {
		return u.stepFailed(ctx, c, v.head, err, &s)
	}
	return pass{done: stale, sent: &s}, nil
}

// stepFailed records err, a step's error after the row head was taken, on the row, in a short write transaction of
// its own (M8 P2d spec §2.7 step 5, R12): an error more, the row due again after 2^errors seconds, at most a minute.
// From its stepErrorLimit-th the delivery is given up (giveUp), with an ERROR line; when that fails, its log row
// refused say, it is not given up: the error is recorded as any other and the step tried again, until at the
// unloggedLimit-th the row ends with the ERROR line alone. Nothing is counted, failing_since stays, and the chain
// goes on: the step yields. Only when the record fails too is err the caller's, River's, with why it did. sent is the
// request the turn sent, nil for none.
func (u *Drain) stepFailed(ctx context.Context, c Chain, head HeadRow, err error, sent *posting) (pass, error) {
	if errs := head.Errors + 1; errs >= stepErrorLimit {
		stale, unlogged := u.giveUp(ctx, c, head, errs)
		switch {
		case unlogged != nil:
			err = fmt.Errorf("%w; logging that delivery %s is given up failed too: %w", err, head.ID, unlogged)
		case stale:
			return pass{done: true, sent: sent}, nil
		default:
			u.givenUp(ctx, c, head, errs, err)
			return pass{yield: true, sent: sent}, nil
		}
	}
	var errs int
	recorded := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		n, err := u.d.Store.RecordStepError(ctx, head.ID, u.d.RuntimeNow().Add(stepBackoff(head.Errors+1)))
		if errs = n; err != nil || n < unloggedLimit {
			return err
		}
		return u.d.Store.Finish(ctx, head.ID)
	})
	if recorded != nil {
		return pass{sent: sent}, fmt.Errorf("%w; recording that on delivery %s failed too: %w", err, head.ID, recorded)
	}
	if errs >= unloggedLimit {
		u.givenUp(ctx, c, head, errs, err)
	} else {
		u.d.Logger.WarnContext(ctx, "webhook delivery: a step failed on it", "webhook", c.WebhookID, "delivery", head.ID, "errors", errs, "error", err)
	}
	return pass{yield: true, sent: sent}, nil
}

// giveUp ends the row head after its errs-th error of a step, in one short write transaction with the log row that
// tells the webhook's owner so (ErrorInternal): neither without the other. The owner and the URL are the webhook's
// now, as the recheck itself may be what failed. The row names the event as a request's does, never its resource,
// which nerve may not have come to see that he reads. A token no longer the webhook's, its row purged too, is stale:
// nothing is written.
func (u *Drain) giveUp(ctx context.Context, c Chain, head HeadRow, errs int) (stale bool, err error) {
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		held, err := u.d.Store.HoldsChain(ctx, c.WebhookID, c.ChainID)
		if stale = !held; err != nil || stale {
			return err
		}
		h, found, err := u.d.Store.HookForDelivery(ctx, c.WebhookID)
		if stale = !found; err != nil || stale {
			return err
		}
		if err := u.d.Store.InsertLog(ctx, DeliveryLog{ID: u.d.NewID(), WebhookID: c.WebhookID, OwnerID: h.OwnerID, DeliveryID: head.ID,
			EventID: head.EventID, EventType: head.EventType, Attempt: head.Attempts + 1, RequestURL: h.URL, ErrorKind: ErrorInternal,
			GivenUpAfter: errs, CreatedAt: u.d.Clock.Now()}); err != nil {
			return err
		}
		return u.d.Store.Finish(ctx, head.ID)
	})
	return stale, err
}

// givenUp logs that nerve gave the delivery head up after errs errors of a step, the last err.
func (u *Drain) givenUp(ctx context.Context, c Chain, head HeadRow, errs int, err error) {
	u.d.Logger.ErrorContext(ctx, "webhook delivery given up: a step failed on it again and again", "webhook", c.WebhookID, "delivery", head.ID,
		"event_type", head.EventType, "errors", errs, "error", err)
}

// stepBackoff is how long a row waits after its n-th step's error: 2^n seconds, at most stepBackoffCap (M8 P2d spec
// R12). The doubling stops at the cap, so no count overflows.
func stepBackoff(n int) time.Duration {
	backoff := time.Second
	for i := 0; i < n && backoff < stepBackoffCap; i++ {
		backoff *= 2
	}
	return min(backoff, stepBackoffCap)
}
