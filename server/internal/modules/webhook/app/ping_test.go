package app_test

import (
	"bytes"
	"errors"
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ping runs alice's test delivery of the webhook id in w, enqueued through p, with deliveries on or not.
func ping(t *testing.T, w *world, p *pings, on bool, id uuid.UUID) (uuid.UUID, error) {
	return app.NewPing(w.deps(), p, on).Execute(as(t), id)
}

// A test delivery (M8 design 3.7, M8 P2c spec §2.11, R13) reads the webhook without a lock and decides webhook.write on
// its workspace; then, in its transaction, takes the workspace's row FOR SHARE and the webhook's FOR UPDATE, as every
// write of a webhook does, decides again, reads the clock and enqueues one test delivery: to bob's hook, on or off, of
// an event of its own at that moment, of hook's workspace, alice its actor, of no resource and no changes. It writes
// no webhook and takes none over: hook is bob's, as it was. It answers the delivery's id, which is not the event's.
func TestATestDeliveryEnqueuesOneOfItsOwn(t *testing.T) {
	for _, active := range []bool{true, false} {
		w := newWorld()
		w.rows[hook].webhook.Active = active
		was := w.rows[hook].webhook
		p := &pings{w: w}
		got, err := ping(t, w, p, true, hook)
		if err != nil {
			t.Fatal(err)
		}
		wantCalls(t, w, "find hook", "authorize alice webhook.write acme", "begin write", "share workspace acme", "lock hook",
			"authorize alice webhook.write acme", "now", "enqueue hook", "end write")
		if len(p.enqueued) != 1 {
			t.Fatalf("enqueued %+v; want one test delivery", p.enqueued)
		}
		d := p.enqueued[0]
		want := domain.External{ID: d.Event.ID, Type: domain.TypePing, OccurredAt: moment, WorkspaceID: acme, ActorID: &alice}
		if d.ID != got || d.WebhookID != hook || !reflect.DeepEqual(d.Event, want) || d.Event.ID == d.ID || d.ID[6]>>4 != 7 || d.Event.ID[6]>>4 != 7 {
			t.Errorf("answered %s, enqueued %+v; want the delivery's own UUIDv7 and %+v", got, d, want)
		}
		wroteNothing(t, w)
		if !reflect.DeepEqual(w.rows[hook].webhook, was) {
			t.Errorf("hook is %+v after the test delivery; want it as it was", w.rows[hook].webhook)
		}
	}
}

// A test delivery answers its 404 and its 403 before the master switch, so that only an admin learns deliveries are
// off (M8 P2c spec §2.11), and all three before any lock; under the locks, a webhook deleted meanwhile is its 404 and
// a demotion its 403. Each enqueues and writes nothing; an enqueue that fails is the answer.
func TestTheRefusalOrderOfATestDelivery(t *testing.T) {
	member := shared.Grant{WorkspaceRole: shared.RoleMember}
	failed := errors.New("insert failed")
	for _, tt := range []struct {
		name   string
		world  func(*world)
		on     bool
		id     uuid.UUID
		want   func(*testing.T, error)
		locked bool
		err    error
	}{
		{"no such webhook", nil, true, uuid.NewV7(), same(domain.ErrNotFound), false, nil},
		{"a deleted one", func(w *world) { w.rows[hook].deleted = true }, true, hook, same(domain.ErrNotFound), false, nil},
		{"a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), true, hook, same(domain.ErrNotFound), false, nil},
		{"a role refused", decides(member, shared.Forbidden()), true, hook, forbidden, false, nil},
		{"deliveries off × a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), false, hook, same(domain.ErrNotFound), false, nil},
		{"deliveries off × a role refused", decides(member, shared.Forbidden()), false, hook, forbidden, false, nil},
		{"deliveries off", nil, false, hook, same(domain.ErrDeliveryDisabled), false, nil},
		{"deleted while the locks waited", func(w *world) { w.lockedGone = map[uuid.UUID]bool{hook: true} }, true, hook, same(domain.ErrNotFound), true, nil},
		{"demoted meanwhile", decidesUnderTheLock(shared.Forbidden()), true, hook, forbidden, true, nil},
		{"the enqueue failing", nil, true, hook, same(failed), true, failed},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			if tt.world != nil {
				tt.world(w)
			}
			p := &pings{w: w, err: tt.err}
			got, err := ping(t, w, p, tt.on, tt.id)
			tt.want(t, err)
			if got != (uuid.UUID{}) || (tt.err == nil && len(p.enqueued) != 0) || called(w, "begin ") != tt.locked {
				t.Errorf("answered %s, enqueued %+v, calls %q; want nothing, locked %v", got, p.enqueued, w.calls, tt.locked)
			}
			wroteNothing(t, w)
		})
	}
}

// pingAttempt is the one attempt of alice's test delivery of hook, its last.
func pingAttempt() app.Attempt {
	return app.Attempt{Delivery: app.Delivery{ID: deliveryID, WebhookID: hook, Event: domain.External{ID: eventID, Type: domain.TypePing,
		OccurredAt: moment, WorkspaceID: acme, ActorID: &alice}}, Number: 1, MaxAttempts: 1}
}

// A test delivery's attempt is a delivery's (M8 design 3.7, M8 P2c spec §2.11, R13): its places taken, the same recheck
// of the webhook, its owner and its secret, of one off as well and whatever kinds it takes; no render, its data the
// webhook's id; the envelope without changes, signed, with the five headers; the request logged for the owner the
// recheck read. It counts nothing at its one attempt, which is its last, neither a success nor a failure: a 2xx clears
// no failures, and a 500, an unreachable receiver or an address blocked counts none. River retries none of it.
func TestATestDeliveryIsAnAttemptThatCountsNothing(t *testing.T) {
	for _, tt := range []struct {
		name    string
		answer  app.Answer
		outcome app.Outcome
	}{
		{"200", app.Answer{Status: 200}, app.Ended},
		{"500", app.Answer{Status: 500}, app.Retry},
		{"unreachable", app.Answer{Error: app.ErrorUnreachable}, app.Retry},
		{"blocked", app.Answer{Error: app.ErrorBlocked}, app.Stop},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := newCourier()
			c.hook.Active, c.hook.DisabledReason, c.hook.ConsecutiveFailures, c.hook.FailingSince = false, domain.DisabledFailures, 2, &created
			c.hook.Project, c.hook.Issue = false, false
			c.answer = tt.answer
			a := pingAttempt()
			outcome, err := run(t, c, a)
			if outcome != tt.outcome || (err != nil) != (tt.outcome != app.Ended) {
				t.Errorf("Execute = %v, %v; want %v", outcome, err, tt.outcome)
			}
			wantPhases(t, c, slices.Concat(recheck, []string{"post", "begin write", "log bob", "end write"})...)
			body, err := domain.Envelope(a.Event, domain.PingData(hook))
			if err != nil {
				t.Fatal(err)
			}
			if len(c.sent) != 1 || !bytes.Equal(c.sent[0].body, body) || c.sent[0].header["X-Nerve-Event"] != domain.TypePing ||
				c.sent[0].header["X-Nerve-Signature"] != domain.Sign(bobsSecret, sentAt, body) {
				t.Errorf("sent %+v; want once the envelope %s, signed", c.sent, body)
			}
			if len(c.logs) != 1 || c.logs[0].OwnerID != bob || c.logs[0].EventType != domain.TypePing || len(c.failures) != 0 {
				t.Errorf("logged %+v, counted %v; want one row of bob's and no failure", c.logs, c.failures)
			}
		})
	}
}

// A test delivery ends as a delivery does, sending, logging and counting nothing (M8 P2c spec §2.11): deliveries off,
// or its webhook's row purged or deleted; its owner no longer an admin of the workspace turns it off for
// owner_not_admin, and its secret not opening for secret_unavailable, as a delivery's recheck does.
func TestATestDeliveryEndsAsADeliveryDoes(t *testing.T) {
	read := []string{"begin write", "hook hook", "end write"}
	for _, tt := range []struct {
		name     string
		set      func(c *courier)
		calls    []string
		disabled []disabled
	}{
		{"the switch off", func(c *courier) { c.off = true }, nil, nil},
		{"the row purged", func(c *courier) { c.found = false }, read, nil},
		{"deleted", func(c *courier) { c.hook.DeletedAt = &created }, read, nil},
		{"its owner refused", func(c *courier) { c.refuse = shared.Forbidden() },
			[]string{"begin write", "hook hook", "authorize bob webhook.write acme", "disable hook owner_not_admin", "end write"},
			[]disabled{{domain.DisabledOwnerNotAdmin, bob, keyNow}}},
		{"its secret not opening", func(c *courier) { c.openErr = errors.New("message authentication failed") },
			[]string{"begin write", "hook hook", "authorize bob webhook.write acme", "open hook", "disable hook secret_unavailable", "end write"},
			[]disabled{{domain.DisabledSecretUnavailable, bob, keyNow}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := newCourier()
			tt.set(c)
			if outcome, err := run(t, c, pingAttempt()); outcome != app.Ended || err != nil {
				t.Errorf("Execute = %v, %v; want Ended, nil", outcome, err)
			}
			wantPhases(t, c, tt.calls...)
			if !slices.Equal(c.disabled, tt.disabled) || len(c.sent) != 0 || len(c.logs) != 0 || len(c.failures) != 0 {
				t.Errorf("disabled %+v, sent %d, logged %d, counted %d; want disabled %+v and nothing else", c.disabled, len(c.sent),
					len(c.logs), len(c.failures), tt.disabled)
			}
		})
	}
}
