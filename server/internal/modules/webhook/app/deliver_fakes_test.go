package app_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The delivery and the moments of the attempts' tests: alice's renaming of item in acme, delivered to bob's hook
// (bobsHook, fakes_test.go), whose secret is bobsSecret sealed as bobsSealed; the runtime clock reads sentAt when an
// attempt signs, and its request takes postTook; the log row's id is logID.
var (
	deliveryID, eventID, logID = uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	sentAt                     = time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	bobsSecret                 = "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
	rendered                   = []byte(`{"id":"the work item","name":"New"}`)
)

const postTook = 1500 * time.Millisecond

// courier is the fakes of an attempt's ports, one value for all of them but its transactions: the DeliveryStore, the
// Authorizer, the Sealer, the Renderer, the Poster and the business clock. calls logs each call, in order, and where
// each transaction begins and ends, so a test holds the whole order of an attempt's phases.
type courier struct {
	calls []string
	// hook is the webhook HookForDelivery reads, found unless its row is gone; hookErr, logErr and renderErr fail the
	// read, the log's write and the render.
	hook             app.DeliveryHook
	found            bool
	hookErr, logErr  error
	refuse, openErr  error // Authorize's answer for the owner, and Open's
	rendering        shared.Rendering
	renderErr        error
	answer           app.Answer
	inPost, inRender func() // what happens while the request or the render is in flight
	off              bool   // the master switch
	runtimeNow       time.Time
	disabled         []disabled
	failures         []failure
	logs             []app.DeliveryLog
	sent             []request
}

// disabled is a call of Disable: the reason and the facts it was judged on.
type disabled struct {
	reason domain.DisabledReason
	owner  uuid.UUID
	keyID  [16]byte
}

// failure is a call of RecordFailure: its moment, the window and whether the attempt was final.
type failure struct {
	at    time.Time
	after time.Duration
	final bool
}

// request is a call of Post.
type request struct {
	url    string
	header map[string]string
	body   []byte
}

// newCourier is bob's hook as an attempt reads it, on and taking the work items' events, its secret opening; bob is
// an admin of acme; the work item renders visible; the receiver answers 200 with no body.
func newCourier() *courier {
	return &courier{hook: app.DeliveryHook{Webhook: bobsHook(), Sealed: bobsSealed}, found: true,
		rendering: shared.Rendering{Seen: shared.RenderVisible, JSON: rendered}, answer: app.Answer{Status: 200}, runtimeNow: sentAt}
}

// attempt is the number-th of max attempts of the delivery of alice's renaming of item to hook.
func attempt(number, max int) app.Attempt {
	return app.Attempt{Delivery: app.Delivery{ID: deliveryID, WebhookID: hook, Event: domain.External{ID: eventID, Type: "issue.updated",
		OccurredAt: moment, WorkspaceID: acme, ActorID: &alice, Resource: domain.Resource{Kind: domain.KindIssue, ID: item},
		Changes: []domain.Change{{Field: "name", OldValue: text("Old"), NewValue: text("New")}}}}, Number: number, MaxAttempts: max}
}

// deliver is the attempt over c's ports and limiter, its webhook turned off once it has failed for an hour
// (webhook.disable_after), the release "1.2.3".
func (c *courier) deliver(limiter *app.Limiter) *app.Deliver {
	return app.NewDeliver(app.DeliverDeps{Store: c, Authorizer: c, Sealer: c, Renderer: c, Poster: c, Limiter: limiter,
		Tx: phase{c, "write"}, ReadTx: phase{c, "read"}, Clock: c, RuntimeNow: func() time.Time { return c.runtimeNow },
		NewID: func() uuid.UUID { return logID }, Enabled: !c.off, DisableAfter: time.Hour, Version: "1.2.3"})
}

// run is an attempt a over c's ports, its places free (four a workspace).
func run(t *testing.T, c *courier, a app.Attempt) (app.Outcome, error) {
	return c.deliver(app.NewLimiter(4)).Execute(t.Context(), a)
}

// name is how the calls log id.
func (c *courier) name(id uuid.UUID) string {
	return map[uuid.UUID]string{alice: "alice", bob: "bob", acme: "acme", globex: "globex", hook: "hook"}[id]
}

func (c *courier) log(format string, args ...any) {
	c.calls = append(c.calls, fmt.Sprintf(format, args...))
}

func (c *courier) HookForDelivery(_ context.Context, id uuid.UUID) (app.DeliveryHook, bool, error) {
	c.log("hook %s", c.name(id))
	return c.hook, c.found, c.hookErr
}

func (c *courier) Disable(_ context.Context, id uuid.UUID, reason domain.DisabledReason, owner uuid.UUID, keyID [16]byte) (bool, error) {
	c.log("disable %s %s", c.name(id), reason)
	c.disabled = append(c.disabled, disabled{reason, owner, keyID})
	return true, nil
}

func (c *courier) RecordFailure(_ context.Context, id uuid.UUID, at time.Time, after time.Duration, final bool) error {
	c.log("fail %s", c.name(id))
	c.failures = append(c.failures, failure{at, after, final})
	return nil
}

func (c *courier) ClearFailures(_ context.Context, id uuid.UUID) error {
	c.log("clear %s", c.name(id))
	return nil
}

func (c *courier) InsertLog(_ context.Context, l app.DeliveryLog) error {
	c.log("log %s", c.name(l.OwnerID))
	c.logs = append(c.logs, l)
	return c.logErr
}

func (c *courier) Authorize(_ context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	c.log("authorize %s %s %s", c.name(actor.UserID), action, c.name(t.WorkspaceID))
	return admin, c.refuse
}

func (c *courier) Seal([]byte, uuid.UUID) []byte { panic("an attempt seals no secret") }

func (c *courier) KeyID() [16]byte { return keyNow }

// Open opens bobsSealed, of any webhook, as bobsSecret, unless openErr says it does not open.
func (c *courier) Open(sealed []byte, id uuid.UUID) ([]byte, error) {
	c.log("open %s", c.name(id))
	if c.openErr != nil || !slices.Equal(sealed, bobsSealed) {
		return nil, errors.Join(c.openErr, errors.New("not opened"))
	}
	return []byte(bobsSecret), nil
}

func (c *courier) Render(_ context.Context, reader uuid.UUID, r domain.Resource) (shared.Rendering, error) {
	c.log("render %s %s", c.name(reader), r.Kind)
	if c.inRender != nil {
		c.inRender()
	}
	return c.rendering, c.renderErr
}

// Post takes postTook on the runtime clock.
func (c *courier) Post(_ context.Context, url string, header map[string]string, body []byte) app.Answer {
	c.log("post")
	c.sent = append(c.sent, request{url, header, body})
	c.runtimeNow = c.runtimeNow.Add(postTook)
	if c.inPost != nil {
		c.inPost()
	}
	return c.answer
}

// Now is the business clock.
func (c *courier) Now() time.Time { return moment }

// phase is a fake transaction manager of the courier: it logs where its transaction begins and ends, named.
type phase struct {
	c    *courier
	name string
}

func (p phase) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	p.c.log("begin %s", p.name)
	err := fn(ctx)
	p.c.log("end %s", p.name)
	return err
}

// wantPhases fails t unless the attempt's calls were want, in order.
func wantPhases(t *testing.T, c *courier, want ...string) {
	t.Helper()
	if !slices.Equal(c.calls, want) {
		t.Errorf("calls\n%q\nwant\n%q", c.calls, want)
	}
}

// recheck is the calls of an attempt's recheck that decides to deliver: the webhook read, its owner bob decided on
// and its secret opened, in a write transaction.
var recheck = []string{"begin write", "hook hook", "authorize bob webhook.write acme", "open hook", "end write"}

// rendering is the calls of the render that follows it, as bob, in a read transaction of its own.
var rendering = []string{"begin read", "render bob issue", "end read"}
