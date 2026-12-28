package app_test

import (
	"errors"
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// remove runs alice's deletion of the webhook id, in w.
func remove(t *testing.T, w *world, id uuid.UUID) error {
	return app.NewDeleteWebhook(w.deps()).Execute(as(t), id)
}

// A deletion reads the webhook by its id without a lock and decides webhook.write on its workspace; then, in its
// transaction, takes the workspace's row FOR SHARE and the webhook's FOR UPDATE, decides again, and only then reads
// the clock and soft-deletes it, deleted and last changed by the caller at that moment (M8 P2b spec §2.8, R11). It
// resolves nothing, and it takes nothing over: another admin's deletion leaves the owner bob (M8 design 3.6).
func TestDeletingAWebhook(t *testing.T) {
	w := newWorld()
	if err := remove(t, w, hook); err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "FindWebhook hook outside tx", "Authorize alice webhook.write acme outside tx", "Begin write", "ShareWorkspaceByID acme", "LockWebhook hook",
		"Authorize alice webhook.write acme", "Now", "DeleteWebhook hook by alice", "Commit write")
	if !reflect.DeepEqual(w.deletions, []deletion{{id: hook, by: alice, at: moment}}) {
		t.Errorf("deleted %+v; want hook by alice at the moment", w.deletions)
	}
	if r := w.rows[hook]; !r.deleted || r.webhook.OwnerID != bob || len(w.changes) != 0 || len(w.secrets) != 0 {
		t.Errorf("stored %+v, changes %+v, new secrets %+v; want hook deleted, still bob's, nothing else written", r, w.changes, w.secrets)
	}
}

// Every webhook a deletion cannot have is webhook.not_found, the one value, and a role the rule refuses is 403,
// before any lock (M8 P2b spec §2.8, R3); under the locks, a webhook deleted meanwhile, its workspace deleted or no
// longer seen is webhook.not_found and a demotion 403 (step 4). Nothing is deleted.
func TestTheRefusalsOfADeletion(t *testing.T) {
	member := shared.Grant{WorkspaceRole: shared.RoleMember}
	for _, tt := range []struct {
		name   string
		world  func(*world)
		want   func(*testing.T, error)
		locked bool // the refusal is under the locks
	}{
		{"no such webhook", func(w *world) { delete(w.rows, hook) }, same(domain.ErrNotFound), false},
		{"a deleted one", func(w *world) { w.rows[hook].deleted = true }, same(domain.ErrNotFound), false},
		{"its workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), same(domain.ErrNotFound), false},
		{"a member", decides(member, shared.Forbidden()), forbidden, false},
		{"deleted meanwhile", func(w *world) { w.lockedGone = map[uuid.UUID]bool{hook: true} }, same(domain.ErrNotFound), true},
		{"its workspace deleted meanwhile", func(w *world) { w.workspaceGone = map[uuid.UUID]bool{acme: true} }, same(domain.ErrNotFound), true},
		{"no longer seen", decidesUnderTheLock(shared.ErrNotVisible), same(domain.ErrNotFound), true},
		{"demoted meanwhile", decidesUnderTheLock(shared.Forbidden()), forbidden, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			tt.world(w)
			tt.want(t, remove(t, w, hook))
			wroteNothing(t, w)
			if called(w, "Begin ") != tt.locked {
				t.Errorf("calls %q; want a transaction begun %v", w.calls, tt.locked)
			}
		})
	}
}

// The store's error is the deletion's answer.
func TestADeletionsFailedWrite(t *testing.T) {
	w := newWorld()
	w.writeErr = errors.New("delete failed")
	if err := remove(t, w, hook); !errors.Is(err, w.writeErr) {
		t.Errorf("err = %v; want the store's", err)
	}
}
