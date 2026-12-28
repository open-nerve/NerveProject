package app_test

import (
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ping runs alice's test delivery of the webhook id in w, its chain p's, with deliveries on or not, the runtime clock
// at due, which the world logs.
func ping(t *testing.T, w *world, p *pings, on bool, id uuid.UUID) (uuid.UUID, error) {
	runtimeNow := func() time.Time {
		w.log("RuntimeNow")
		return due
	}
	return app.NewPing(w.deps(), p, p, on, runtimeNow).Execute(as(t), id)
}

// A test delivery (M8 design 3.7, M8 P2c spec §2.11, R13, M8 P2d spec §2.8, R10) reads the webhook without a lock and
// decides webhook.write on its workspace; then, in its transaction, takes the workspace's row FOR SHARE and the
// webhook's FOR UPDATE, as every write of a webhook does, decides again, reads the clocks and, in this order, inserts
// one test delivery at the head of the webhook's chain, starts the chain unless it has one and enqueues the drain of
// the chain it started: to bob's hook, on or off, of an event of its own at the business moment, of hook's workspace,
// alice its actor, of no resource and no changes, due at the runtime moment, at which the chain starts. It writes no
// webhook and takes none over: hook is bob's, as it was. It answers the delivery's id, which is not the event's; with a
// test delivery of the webhook pending, that one's, which it was coalesced into, and a chain the webhook has already
// is started and enqueued none.
func TestATestDeliveryEnqueuesOneOfItsOwn(t *testing.T) {
	for _, tt := range []struct {
		name    string
		active  bool
		pending uuid.UUID
		chained bool
	}{{"on", true, uuid.UUID{}, false}, {"off", false, uuid.UUID{}, false}, {"one pending, its chain started", true, uuid.NewV7(), true}} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			w.rows[hook].webhook.Active = tt.active
			was := w.rows[hook].webhook
			p := &pings{w: w, pending: tt.pending, chained: tt.chained}
			got, err := ping(t, w, p, true, hook)
			if err != nil {
				t.Fatal(err)
			}
			drains := "Enqueue [hook]"
			if tt.chained {
				drains = "Enqueue []"
			}
			wantCalls(t, w, "FindWebhook hook outside tx", "Authorize alice webhook.write acme outside tx", "Begin write", "ShareWorkspaceByID acme", "LockWebhook hook",
				"Authorize alice webhook.write acme", "Now", "RuntimeNow", "EnqueuePing hook", "StartChains [hook]", drains, "Commit write")
			if len(p.enqueued) != 1 {
				t.Fatalf("enqueued %+v; want one test delivery", p.enqueued)
			}
			d := p.enqueued[0]
			want := domain.External{ID: d.Event.ID, Type: domain.TypePing, OccurredAt: moment, WorkspaceID: acme, ActorID: &alice}
			if d.WebhookID != hook || !reflect.DeepEqual(d.Event, want) || !d.Due.Equal(due) || d.Event.ID == d.ID || d.ID[6]>>4 != 7 ||
				d.Event.ID[6]>>4 != 7 {
				t.Errorf("enqueued %+v; want the delivery's own UUIDv7, %+v, due at %s", d, want, due)
			}
			answer := d.ID
			if tt.pending != (uuid.UUID{}) {
				answer = tt.pending
			}
			if got != answer {
				t.Errorf("answered %s; want %s", got, answer)
			}
			if !p.at.Equal(due) || (!tt.chained && len(p.started) != 1) || (tt.chained && len(p.started) != 0) {
				t.Errorf("the chain started at %s, drains enqueued %+v; want at %s, that of the chain started alone", p.at, p.started, due)
			}
			wroteNothing(t, w)
			if !reflect.DeepEqual(w.rows[hook].webhook, was) {
				t.Errorf("hook is %+v after the test delivery; want it as it was", w.rows[hook].webhook)
			}
		})
	}
}

// A test delivery answers its 404 and its 403 before the master switch, so that only an admin learns deliveries are
// off (M8 P2c spec §2.11), and all three before any lock; under the locks, a webhook deleted meanwhile is its 404 and
// a demotion its 403. Each enqueues and writes nothing; an insert, a start or an enqueue that fails is the answer.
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
		fail   string
	}{
		{"no such webhook", nil, true, uuid.NewV7(), same(domain.ErrNotFound), false, ""},
		{"a deleted one", func(w *world) { w.rows[hook].deleted = true }, true, hook, same(domain.ErrNotFound), false, ""},
		{"a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), true, hook, same(domain.ErrNotFound), false, ""},
		{"a role refused", decides(member, shared.Forbidden()), true, hook, forbidden, false, ""},
		{"deliveries off × a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), false, hook, same(domain.ErrNotFound), false, ""},
		{"deliveries off × a role refused", decides(member, shared.Forbidden()), false, hook, forbidden, false, ""},
		{"deliveries off", nil, false, hook, same(domain.ErrDeliveryDisabled), false, ""},
		{"deleted while the locks waited", func(w *world) { w.lockedGone = map[uuid.UUID]bool{hook: true} }, true, hook, same(domain.ErrNotFound), true, ""},
		{"demoted meanwhile", decidesUnderTheLock(shared.Forbidden()), true, hook, forbidden, true, ""},
		{"the insert failing", nil, true, hook, same(failed), true, "ping"},
		{"the start failing", nil, true, hook, same(failed), true, "start"},
		{"the enqueue failing", nil, true, hook, same(failed), true, "drains"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			if tt.world != nil {
				tt.world(w)
			}
			p := &pings{w: w, fail: tt.fail, err: failed}
			got, err := ping(t, w, p, tt.on, tt.id)
			tt.want(t, err)
			if got != (uuid.UUID{}) || (tt.fail == "" && len(p.enqueued) != 0) || called(w, "Begin ") != tt.locked {
				t.Errorf("answered %s, enqueued %+v, calls %q; want nothing, locked %v", got, p.enqueued, w.calls, tt.locked)
			}
			wroteNothing(t, w)
		})
	}
}
