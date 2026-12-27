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
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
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

// drainRequest is a call of Post.
type drainRequest struct {
	url    string
	header map[string]string
	body   []byte
}

// drainLog is the calls of a drain's ports in order, with where each transaction begins and ends, so a test holds the
// whole order of a drain's phases; names are what it calls the ids.
type drainLog struct {
	calls []string
	names map[uuid.UUID]string
}

func (l *drainLog) log(format string, args ...any) {
	l.calls = append(l.calls, fmt.Sprintf(format, args...))
}

// drainRuntime is the runtime clock: its last read, each read tick later.
type drainRuntime struct {
	runtime time.Time
	tick    time.Duration
}

func (c *drainRuntime) now() time.Time {
	c.runtime = c.runtime.Add(c.tick)
	return c.runtime
}

// drainWorld is a drain and the fakes of its ports, one for each, which note their calls in one log. job is the token
// the job carries; enabled whether deliveries are on, started when the process did, and logged what the drain logged.
type drainWorld struct {
	*drainLog
	*drainRuntime
	*drainStore
	*drainOwners
	*drainSealer
	*drainRenderer
	*drainPoster
	*drainSlots
	job     uuid.UUID
	enabled bool
	started time.Time
	logged  bytes.Buffer
}

// newDrainWorld is bob's hook, on and taking the work items' events, its secret opening, its chain's job holding the
// token; bob is an admin of acme; each request takes drainTook and is answered 200; the work items render visible;
// deliveries are on, the process up for a day; and n rows, r1 to rn.
func newDrainWorld(n int) *drainWorld {
	token := uuid.NewV7()
	log := &drainLog{names: map[uuid.UUID]string{alice: "alice", bob: "bob", acme: "acme", hook: "hook"}}
	clock := &drainRuntime{runtime: drainStart, tick: drainTick}
	w := &drainWorld{drainLog: log, drainRuntime: clock,
		drainStore: &drainStore{drainLog: log, drainRuntime: clock, token: token, found: true,
			hook: app.DeliveryHook{Webhook: bobsHook(), Sealed: bobsSealed}},
		drainOwners: &drainOwners{drainLog: log, refuse: map[uuid.UUID]error{}},
		drainSealer: &drainSealer{drainLog: log},
		drainRenderer: &drainRenderer{drainLog: log, rendering: shared.Rendering{Seen: shared.RenderVisible, JSON: drainData},
			renderErr: func(domain.Resource) error { return nil }},
		drainPoster: &drainPoster{drainLog: log, drainRuntime: clock, took: func(int) time.Duration { return drainTook },
			answer: func(int) app.Answer { return app.Answer{Status: 200} }},
		drainSlots: &drainSlots{drainLog: log},
		job:        token, enabled: true, started: moment.Add(-24 * time.Hour)}
	w.add(n)
	return w
}

// drain is the drain over w's ports: its slice 2 s, an attempt of 1 s or more slow, a webhook turned off once it has
// failed, or fallen behind, for an hour, the release "1.2.3".
func (w *drainWorld) drain() *app.Drain {
	return app.NewDrain(app.DrainDeps{Store: w.drainStore, Authorizer: w.drainOwners, Sealer: w.drainSealer, Renderer: w.drainRenderer,
		Poster: w.drainPoster, Slots: w.drainSlots, Tx: drainTx{w.drainLog, "write"}, ReadTx: drainTx{w.drainLog, "read"},
		Clock: clocktest.At(moment), RuntimeNow: w.now, NewID: uuid.NewV7, Enabled: w.enabled, RetryDelays: drainDelays,
		DisableAfter: time.Hour, Version: "1.2.3", Slice: 2 * time.Second, SlowAttempt: time.Second, StartedAt: w.started,
		Logger: slog.New(slog.NewTextHandler(&w.logged, nil))})
}

// work is a step of the chain w's job carries.
func (w *drainWorld) work(t *testing.T) (app.DrainOutcome, error) {
	t.Helper()
	return w.drain().Work(t.Context(), hook, acme, w.job)
}

// drainOwners is the Authorizer: refuse is its answer by account, an admin's allowance to any other.
type drainOwners struct {
	*drainLog
	refuse map[uuid.UUID]error
}

func (o *drainOwners) Authorize(_ context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	o.log("authorize %s %s %s", o.names[actor.UserID], action, o.names[t.WorkspaceID])
	return admin, o.refuse[actor.UserID]
}

// drainSealer opens bob's secret, or fails with openErr.
type drainSealer struct {
	*drainLog
	openErr error
}

func (s *drainSealer) Seal([]byte, uuid.UUID) []byte { panic("a drain seals no secret") }

func (s *drainSealer) KeyID() [16]byte { return keyNow }

func (s *drainSealer) Open(sealed []byte, _ uuid.UUID) ([]byte, error) {
	s.log("open")
	if s.openErr != nil || !slices.Equal(sealed, bobsSealed) {
		return nil, errors.Join(s.openErr, errors.New("not opened"))
	}
	return []byte(drainSecret), nil
}

// drainRenderer answers rendering, or renderErr of the resource; inRender runs while a render is in flight.
type drainRenderer struct {
	*drainLog
	rendering shared.Rendering
	renderErr func(r domain.Resource) error
	inRender  func()
}

func (d *drainRenderer) Render(_ context.Context, reader uuid.UUID, r domain.Resource) (shared.Rendering, error) {
	d.log("render %s %s", d.names[reader], r.Kind)
	if d.inRender != nil {
		d.inRender()
	}
	return d.rendering, d.renderErr(r)
}

// drainPoster is the Poster: its n-th request (from 1) takes took(n) of the runtime clock and answers answer(n);
// inPost runs while one is in flight, and sent are those it was given.
type drainPoster struct {
	*drainLog
	*drainRuntime
	took   func(n int) time.Duration
	answer func(n int) app.Answer
	inPost func()
	sent   []drainRequest
}

func (p *drainPoster) Post(_ context.Context, url string, header map[string]string, body []byte) app.Answer {
	p.log("post")
	p.sent = append(p.sent, drainRequest{url, header, body})
	p.runtime = p.runtime.Add(p.took(len(p.sent)))
	if p.inPost != nil {
		p.inPost()
	}
	return p.answer(len(p.sent))
}

// drainSlots is the WorkspaceSlots: refusal is Take's, released the slow each release told.
type drainSlots struct {
	*drainLog
	refusal  app.Refusal
	released []bool
}

func (l *drainSlots) Take(workspace, webhook uuid.UUID) (func(slow bool), app.Refusal) {
	l.log("take %s %s", l.names[workspace], l.names[webhook])
	return func(slow bool) {
		l.log("release slow=%t", slow)
		l.released = append(l.released, slow)
	}, l.refusal
}

// drainTx is a fake transaction manager of a drain: it logs where its transaction begins and ends, named.
type drainTx struct {
	*drainLog
	name string
}

func (t drainTx) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	t.log("begin %s", t.name)
	err := fn(context.WithValue(ctx, inDrainTx{}, t.name))
	t.log("end %s", t.name)
	return err
}
