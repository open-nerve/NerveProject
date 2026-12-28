package app_test

import (
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// get runs alice's read of the webhook id, in w.
func get(t *testing.T, w *world, id uuid.UUID) (app.View, error) {
	return app.NewGetWebhook(w.deps()).Execute(as(t), id)
}

// A get reads, in one read-only snapshot transaction of its own, the webhook by its id without a lock and decides
// webhook.read on its workspace (M8 P2b spec §2.8); it answers the webhook, another admin's as well, and whether
// its secret opens under the sealer's key now. No lock, no clock, no write.
func TestGettingAWebhook(t *testing.T) {
	for _, tt := range []struct {
		name      string
		key       [16]byte
		available bool
	}{
		{"sealed under the key now", keyNow, true},
		{"sealed under an earlier key", keyOld, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			w.keyID = tt.key
			got, err := get(t, w, hook)
			if err != nil {
				t.Fatal(err)
			}
			wantCalls(t, w, "Begin read", "FindWebhook hook", "Authorize alice webhook.read acme", "Commit read")
			if !reflect.DeepEqual(got, app.View{Webhook: bobsHook(), SecretAvailable: tt.available}) {
				t.Errorf("got %+v; want hook, its secret available %v", got, tt.available)
			}
		})
	}
}

// Every webhook a get cannot answer is webhook.not_found, the one value: one that is not there, a deleted one, and
// one of a workspace the caller does not see; a role the rule refuses is the Authorizer's 403 (M8 design 3.10).
func TestTheRefusalsOfAGet(t *testing.T) {
	for _, tt := range []struct {
		name  string
		world func(*world)
		want  func(*testing.T, error)
	}{
		{"no such webhook", func(w *world) { delete(w.rows, hook) }, same(domain.ErrNotFound)},
		{"a deleted one", func(w *world) { w.rows[hook].deleted = true }, same(domain.ErrNotFound)},
		{"its workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), same(domain.ErrNotFound)},
		{"a member", decides(shared.Grant{WorkspaceRole: shared.RoleMember}, shared.Forbidden()), forbidden},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			tt.world(w)
			got, err := get(t, w, hook)
			tt.want(t, err)
			if !reflect.DeepEqual(got, app.View{}) {
				t.Errorf("got %+v; want nothing", got)
			}
		})
	}
}
