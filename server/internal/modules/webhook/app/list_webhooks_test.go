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
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// list runs alice's list of the webhooks of the workspace slug names, in w.
func list(t *testing.T, w *world, slug string) ([]app.View, error) {
	return app.NewListWebhooks(w.deps()).Execute(as(t), slug)
}

// A list reads, in one read-only snapshot transaction of its own, the workspace its slug names without a lock,
// decides webhook.read on it, and answers the store's list of its undeleted webhooks, the newest first, each with
// whether its secret opens under the sealer's key now: its key id is the sealer's (M8 P2b spec §2.8, M8 design
// 3.4). No lock, no clock, no write.
func TestListingTheWebhooks(t *testing.T) {
	w := newWorld()
	later := bobsHook()
	later.ID, later.URL, later.SecretKeyID, later.CreatedAt = uuid.NewV7(), "https://example.com/later", keyOld, created.Add(time.Hour)
	w.rows[later.ID] = &row{webhook: later, sealed: []byte("sealed under an old key")}
	gone := bobsHook()
	gone.ID, gone.URL = uuid.NewV7(), "https://example.com/gone"
	w.rows[gone.ID] = &row{webhook: gone, sealed: []byte("sealed"), deleted: true}
	elsewhere := bobsHook()
	elsewhere.ID, elsewhere.WorkspaceID = uuid.NewV7(), uuid.NewV7()
	w.rows[elsewhere.ID] = &row{webhook: elsewhere, sealed: []byte("sealed")}
	got, err := list(t, w, "acme")
	if err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "Begin read", "WorkspaceBySlug acme", "Authorize alice webhook.read acme", "ListWebhooks acme", "Commit read")
	want := []app.View{{Webhook: later, SecretAvailable: false}, {Webhook: bobsHook(), SecretAvailable: true}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("listed %+v\nwant %+v", got, want)
	}
}

// After the instance's signing key changed, no webhook sealed under the earlier one has its secret available
// (M8 design 3.4): availability is the sealer's key id now, never the stored one's alone.
func TestAListAfterTheSigningKeyChanged(t *testing.T) {
	w := newWorld()
	w.keyID = keyOld
	got, err := list(t, w, "acme")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, []app.View{{Webhook: bobsHook(), SecretAvailable: false}}) {
		t.Errorf("listed %+v; want hook, its secret unavailable", got)
	}
}

// A list's workspace that is not there or deleted, or that the caller does not see, is workspace.not_found, the one
// value; a role the rule refuses, any but an admin's, is the Authorizer's 403 (M8 design 3.10); and nothing is
// listed.
func TestTheRefusalsOfAList(t *testing.T) {
	for _, tt := range []struct {
		name  string
		world func(*world)
		want  func(*testing.T, error)
	}{
		{"no such workspace", func(w *world) { delete(w.slugs, "acme") }, same(domain.ErrWorkspaceNotFound)},
		{"a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), same(domain.ErrWorkspaceNotFound)},
		{"a member", decides(shared.Grant{WorkspaceRole: shared.RoleMember}, shared.Forbidden()), forbidden},
		{"a guest", decides(shared.Grant{WorkspaceRole: shared.RoleGuest}, shared.Forbidden()), forbidden},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			tt.world(w)
			got, err := list(t, w, "acme")
			tt.want(t, err)
			if got != nil {
				t.Errorf("listed %+v", got)
			}
			sharedtest.WantNone(t, w.calls, "ListWebhooks")
		})
	}
}

// A call without an actor is 401, before any read: the routes require one.
func TestAListWithoutAnActor(t *testing.T) {
	w := newWorld()
	_, err := app.NewListWebhooks(w.deps()).Execute(t.Context(), "acme")
	if !errors.Is(err, shared.Unauthenticated()) || len(w.calls) != 0 {
		t.Errorf("err = %v, calls %q; want 401 and no call", err, w.calls)
	}
}
