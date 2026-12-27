package app_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The moments of the drains' tests: the runtime clock starts at drainStart and moves drainTick at each read, a request
// taking drainTook more; the business clock reads moment (fakes_test.go). The process started a day before moment; the
// rows' events happened a minute before it. Each delivery is tried six times, after the five drainDelays.
var (
	drainStart  = time.Date(2026, 12, 8, 10, 0, 0, 0, time.UTC)
	drainDelays = []time.Duration{time.Minute, 2 * time.Minute, 3 * time.Minute, 4 * time.Minute, 5 * time.Minute}
	drainSecret = "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
	drainData   = []byte(`{"id":"the work item","name":"New"}`)
	// errDrainFailed is a port's error.
	errDrainFailed = errors.New("failed")
)

const (
	drainTick = time.Millisecond
	drainTook = 100 * time.Millisecond
)

// inDrainTx marks the context of a drain's fake transaction with its name, "write" or "read".
type inDrainTx struct{}

// drainRow is a pending row as the fake keeps it: what Head reads of it, and when it is due.
type drainRow struct {
	app.HeadRow
	due time.Time
}

// drainRequest is a call of Post.
type drainRequest struct {
	url    string
	header map[string]string
	body   []byte
}

// drainFailure is a call of RecordFailure.
type drainFailure struct {
	at    time.Time
	after time.Duration
	final bool
}

// drainWorld is the fakes of a drain's ports, one value for all of them but its transactions: the DrainStore, the
// Authorizer, the Sealer, the Renderer, the Poster, the WorkspaceSlots and both clocks. calls logs each call in order,
// and where each transaction begins and ends, so a test holds the whole order of a drain's phases.
//
// As the DrainStore it does again in Go what these rules of the store's SQL say, so that a chain runs over several
// steps. Nothing compares the two: whoever changes a rule in adapter/postgres changes it here, and the test there that
// holds it tells which one it is.
//   - Beat, HoldsChain, Head and EndIfIdle answer only to the chain's token: TestOnlyTheTokenHoldsTheChain, which also
//     has EndIfIdle ask for a transaction.
//   - The head is the pending test delivery, then the due row of the earliest moment, then of the least id, here the
//     first added: TestHeadIsThePingThenTheDueRowsByMomentAndID.
//   - EndIfIdle keeps a chain with a head, and ends another with its earliest row's moment as wake_at:
//     TestEndIfIdleEndsAtTheEarliestRowOrKeepsTheChain.
//   - Reschedule counts an attempt, RecordStepError an error, 0 of a row gone, Finish deletes the row, EndDeliveries at
//     most its batch, the test delivery only when told: TestARowsAttemptsErrorsAndEnd.
//   - DisableForBacklog writes only a webhook that is on and undeleted:
//     TestDisableForBacklogTurnsOffOnlyAnUndeletedWebhookThatIsOn. DisableForOwner and DisableForSecret, besides, only
//     while the owner or the key judged is still its own: TestDisableWritesOnlyWhileTheFactItJudgedStands.
//
// RecordFailure and ClearFailures only note the call: which failure turns a webhook off is the store's alone
// (TestRecordFailureCountsEveryFailureAndJudgesTheWindowOnTheFinalOne).
type drainWorld struct {
	calls []string
	names map[uuid.UUID]string
	// hook is the webhook HookForDelivery reads, found unless its row is gone; token, the chain's, none when zero; job,
	// the token the job carries; wake, the chain's wake_at once it ended; rows, the pending rows in their order.
	hook       app.DeliveryHook
	found      bool
	token, job uuid.UUID
	wake       *time.Time
	rows       []*drainRow
	// runtime is the runtime clock's last read, each read tick later; the n-th request (from 1) takes took(n) and
	// answers answer(n).
	runtime time.Time
	tick    time.Duration
	took    func(n int) time.Duration
	answer  func(n int) app.Answer
	// refuse is Authorize's answer by account; openErr Open's; rendering and renderErr Render's; hookErr
	// HookForDelivery's, logErr InsertLog's, stepErr RecordStepError's.
	refuse                   map[uuid.UUID]error
	openErr                  error
	rendering                shared.Rendering
	renderErr                func(r domain.Resource) error
	hookErr, logErr, stepErr error
	// inPost and inRender run while the request or the render is in flight; onDisable before DisableForOwner or DisableForSecret judges; atFence
	// in EndIfIdle, after its lock.
	inPost, inRender, onDisable, atFence func()
	// beatHeld makes Beat answer held whatever the token, as when the chain is reclaimed right after it; refusal is
	// Take's; released, the slow each release told.
	beatHeld bool
	refusal  app.Refusal
	released []bool
	enabled  bool
	started  time.Time
	// added counts the rows added, which are named by it.
	added int
	// What the drain did: the reasons it turned the webhook off for, its failures counted, its log rows, its requests,
	// the delays of its reschedules and of its rows' step errors, and what it logged.
	disabled              []domain.DisabledReason
	failures              []drainFailure
	logs                  []app.DeliveryLog
	sent                  []drainRequest
	rescheduled, backoffs []time.Duration
	logged                bytes.Buffer
}

// newDrainWorld is bob's hook, on and taking the work items' events, its secret opening, its chain's job holding the
// token; bob is an admin of acme; each request takes drainTook and is answered 200; the work items render visible;
// deliveries are on, the process up for a day; and n rows, r1 to rn.
func newDrainWorld(n int) *drainWorld {
	token := uuid.NewV7()
	w := &drainWorld{names: map[uuid.UUID]string{alice: "alice", bob: "bob", acme: "acme", hook: "hook"},
		hook: app.DeliveryHook{Webhook: bobsHook(), Sealed: bobsSealed}, found: true, token: token, job: token, runtime: drainStart,
		tick: drainTick, took: func(int) time.Duration { return drainTook }, answer: func(int) app.Answer { return app.Answer{Status: 200} },
		refuse: map[uuid.UUID]error{}, rendering: shared.Rendering{Seen: shared.RenderVisible, JSON: drainData},
		renderErr: func(domain.Resource) error { return nil }, enabled: true, started: moment.Add(-24 * time.Hour)}
	w.add(n)
	return w
}

// add adds n rows, each alice's renaming of a work item of its own, never tried, due at the start.
func (w *drainWorld) add(n int) []*drainRow {
	var added []*drainRow
	for range n {
		r := &drainRow{HeadRow: app.HeadRow{ID: uuid.NewV7(), EventID: uuid.NewV7(), EventType: "issue.updated", OccurredAt: moment.Add(-time.Minute),
			ActorID: &alice, Resource: domain.Resource{Kind: domain.KindIssue, ID: uuid.NewV7()},
			Changes: []byte(`[{"field": "name", "new_value": "New", "old_value": "Old"}]`)}, due: drainStart}
		w.added++
		w.names[r.ID] = fmt.Sprintf("r%d", w.added)
		w.rows, added = append(w.rows, r), append(added, r)
	}
	return added
}

// addPing adds bob's test delivery, named ping.
func (w *drainWorld) addPing() *drainRow {
	r := &drainRow{HeadRow: app.HeadRow{ID: uuid.NewV7(), Ping: true, EventID: uuid.NewV7(), EventType: domain.TypePing, OccurredAt: moment,
		ActorID: &bob, Changes: []byte("[]")}, due: drainStart}
	w.names[r.ID] = "ping"
	w.rows = append(w.rows, r)
	return r
}

// drain is the drain over w's ports: its slice 2 s, an attempt of 1 s or more slow, a webhook turned off once it has
// failed, or fallen behind, for an hour, the release "1.2.3".
func (w *drainWorld) drain() *app.Drain {
	return app.NewDrain(app.DrainDeps{Store: w, Authorizer: w, Sealer: w, Renderer: w, Poster: w, Slots: w, Tx: drainTx{w, "write"},
		ReadTx: drainTx{w, "read"}, Clock: w, RuntimeNow: w.now, NewID: uuid.NewV7, Enabled: w.enabled, RetryDelays: drainDelays,
		DisableAfter: time.Hour, Version: "1.2.3", Slice: 2 * time.Second, SlowAttempt: time.Second, StartedAt: w.started,
		Logger: slog.New(slog.NewTextHandler(&w.logged, nil))})
}

// work is a step of the chain w's job carries.
func (w *drainWorld) work(t *testing.T) (app.DrainOutcome, error) {
	t.Helper()
	return w.drain().Work(t.Context(), hook, acme, w.job)
}

func (w *drainWorld) now() time.Time {
	w.runtime = w.runtime.Add(w.tick)
	return w.runtime
}

func (w *drainWorld) log(format string, args ...any) {
	w.calls = append(w.calls, fmt.Sprintf(format, args...))
}

func (w *drainWorld) row(id uuid.UUID) *drainRow {
	if i := slices.IndexFunc(w.rows, func(r *drainRow) bool { return r.ID == id }); i >= 0 {
		return w.rows[i]
	}
	return nil
}

// head is the pending test delivery, else the row due by now earliest, then the first added.
func (w *drainWorld) head(now time.Time) *drainRow {
	var head *drainRow
	for _, r := range w.rows {
		switch {
		case r.Ping:
			return r
		case !r.due.After(now) && (head == nil || r.due.Before(head.due)):
			head = r
		}
	}
	return head
}

func (w *drainWorld) Beat(_ context.Context, _, chain uuid.UUID, _ time.Time) (bool, error) {
	w.log("beat")
	return chain == w.token || w.beatHeld, nil
}

func (w *drainWorld) HoldsChain(_ context.Context, _, chain uuid.UUID) (bool, error) {
	w.log("holds")
	return chain == w.token, nil
}

func (w *drainWorld) Head(_ context.Context, _, chain uuid.UUID, now time.Time) (app.HeadRow, app.HeadState, error) {
	w.log("head")
	if chain != w.token {
		return app.HeadRow{}, app.HeadStale, nil
	}
	if r := w.head(now); r != nil {
		return r.HeadRow, app.HeadFound, nil
	}
	return app.HeadRow{}, app.HeadNone, nil
}

// EndIfIdle refuses to run outside a write transaction, as the store does.
func (w *drainWorld) EndIfIdle(ctx context.Context, _, chain uuid.UUID, now func() time.Time) (bool, bool, error) {
	w.log("end-if-idle")
	if ctx.Value(inDrainTx{}) != "write" {
		return false, false, errors.New("ending a chain requires a transaction")
	}
	if w.atFence != nil {
		w.atFence()
	}
	switch {
	case chain != w.token:
		return false, true, nil
	case w.head(now()) != nil:
		return true, false, nil
	}
	w.token, w.wake = uuid.Nil(), nil
	for _, r := range w.rows {
		if due := r.due; !r.Ping && (w.wake == nil || due.Before(*w.wake)) {
			w.wake = &due
		}
	}
	return false, false, nil
}

func (w *drainWorld) Finish(_ context.Context, id uuid.UUID) error {
	w.log("finish %s", w.names[id])
	w.rows = slices.DeleteFunc(w.rows, func(r *drainRow) bool { return r.ID == id })
	return nil
}

func (w *drainWorld) Reschedule(_ context.Context, id uuid.UUID, at time.Time) error {
	w.log("reschedule %s", w.names[id])
	w.rescheduled = append(w.rescheduled, at.Sub(w.runtime))
	if r := w.row(id); r != nil {
		r.Attempts, r.due = r.Attempts+1, at
	}
	return nil
}

func (w *drainWorld) RecordStepError(_ context.Context, id uuid.UUID, at time.Time) (int, error) {
	w.log("step-error %s", w.names[id])
	r := w.row(id)
	if w.stepErr != nil || r == nil {
		return 0, w.stepErr
	}
	w.backoffs = append(w.backoffs, at.Sub(w.runtime))
	r.Errors, r.due = r.Errors+1, at
	return r.Errors, nil
}

func (w *drainWorld) EndDeliveries(_ context.Context, _ uuid.UUID, withPing bool, batch int) (int, error) {
	w.log("end rows ping=%t batch=%d", withPing, batch)
	n := 0
	w.rows = slices.DeleteFunc(w.rows, func(r *drainRow) bool {
		ends := n < batch && (withPing || !r.Ping)
		if ends {
			n++
		}
		return ends
	})
	return n, nil
}

func (w *drainWorld) DisableForBacklog(context.Context, uuid.UUID) error {
	w.log("backlog")
	if w.hook.Active && w.hook.DeletedAt == nil {
		w.hook.Active, w.hook.DisabledReason = false, domain.DisabledBacklog
		w.disabled = append(w.disabled, domain.DisabledBacklog)
	}
	return nil
}

func (w *drainWorld) HookForDelivery(context.Context, uuid.UUID) (app.DeliveryHook, bool, error) {
	w.log("hook")
	return w.hook, w.found, w.hookErr
}

func (w *drainWorld) DisableForOwner(_ context.Context, _, owner uuid.UUID) (bool, error) {
	return w.disable(domain.DisabledOwnerNotAdmin, func() bool { return owner == w.hook.OwnerID })
}

func (w *drainWorld) DisableForSecret(_ context.Context, _ uuid.UUID, keyID [16]byte) (bool, error) {
	return w.disable(domain.DisabledSecretUnavailable, func() bool { return keyID == w.hook.SecretKeyID })
}

// disable writes while the webhook is on, undeleted and the fact it was judged on stands, as the store does.
func (w *drainWorld) disable(reason domain.DisabledReason, stands func() bool) (bool, error) {
	w.log("disable %s", reason)
	if w.onDisable != nil {
		w.onDisable()
	}
	written := w.hook.Active && w.hook.DeletedAt == nil && stands()
	if written {
		w.hook.Active, w.hook.DisabledReason = false, reason
		w.disabled = append(w.disabled, reason)
	}
	return written, nil
}

func (w *drainWorld) RecordFailure(_ context.Context, _ uuid.UUID, at time.Time, after time.Duration, final bool) error {
	w.log("fail final=%t", final)
	w.failures = append(w.failures, drainFailure{at, after, final})
	return nil
}

func (w *drainWorld) ClearFailures(context.Context, uuid.UUID) error {
	w.log("clear")
	return nil
}

func (w *drainWorld) InsertLog(_ context.Context, l app.DeliveryLog) error {
	w.log("log %s", w.names[l.OwnerID])
	w.logs = append(w.logs, l)
	return w.logErr
}

func (w *drainWorld) Authorize(_ context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	w.log("authorize %s %s %s", w.names[actor.UserID], action, w.names[t.WorkspaceID])
	return admin, w.refuse[actor.UserID]
}

func (w *drainWorld) Seal([]byte, uuid.UUID) []byte { panic("a drain seals no secret") }

func (w *drainWorld) KeyID() [16]byte { return keyNow }

func (w *drainWorld) Open(sealed []byte, _ uuid.UUID) ([]byte, error) {
	w.log("open")
	if w.openErr != nil || !slices.Equal(sealed, bobsSealed) {
		return nil, errors.Join(w.openErr, errors.New("not opened"))
	}
	return []byte(drainSecret), nil
}

func (w *drainWorld) Render(_ context.Context, reader uuid.UUID, r domain.Resource) (shared.Rendering, error) {
	w.log("render %s %s", w.names[reader], r.Kind)
	if w.inRender != nil {
		w.inRender()
	}
	return w.rendering, w.renderErr(r)
}

func (w *drainWorld) Post(_ context.Context, url string, header map[string]string, body []byte) app.Answer {
	w.log("post")
	w.sent = append(w.sent, drainRequest{url, header, body})
	w.runtime = w.runtime.Add(w.took(len(w.sent)))
	if w.inPost != nil {
		w.inPost()
	}
	return w.answer(len(w.sent))
}

func (w *drainWorld) Take(workspace, webhook uuid.UUID) (func(slow bool), app.Refusal) {
	w.log("take %s %s", w.names[workspace], w.names[webhook])
	return func(slow bool) {
		w.log("release slow=%t", slow)
		w.released = append(w.released, slow)
	}, w.refusal
}

// Now is the business clock.
func (w *drainWorld) Now() time.Time { return moment }

// drainTx is a fake transaction manager of a drainWorld: it logs where its transaction begins and ends, named.
type drainTx struct {
	w    *drainWorld
	name string
}

func (t drainTx) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	t.w.log("begin %s", t.name)
	err := fn(context.WithValue(ctx, inDrainTx{}, t.name))
	t.w.log("end %s", t.name)
	return err
}
