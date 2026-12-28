package app_test

import (
	"bytes"
	"cmp"
	"errors"
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// regenerate runs alice's new secret of the webhook id, in w.
func regenerate(t *testing.T, w *world, id uuid.UUID) (app.WithSecret, error) {
	return app.NewRegenerateWebhookSecret(w.deps()).Execute(as(t), id)
}

// newSecretOf is what RegenerateSecret writes of wh, its secret sealed as sealed.
func newSecretOf(wh domain.Webhook, sealed []byte) app.NewSecret {
	return app.NewSecret{ID: wh.ID, Sealed: sealed, KeyID: wh.SecretKeyID, OwnerID: wh.OwnerID, Active: wh.Active,
		DisabledReason: wh.DisabledReason, ConsecutiveFailures: wh.ConsecutiveFailures, FailingSince: wh.FailingSince, UpdatedAt: wh.UpdatedAt,
		UpdatedByID: wh.UpdatedByID}
}

// A new secret reads the webhook by its id without a lock and decides webhook.write on its workspace; then, in its
// transaction, takes the workspace's row FOR SHARE and the webhook's FOR UPDATE, decides again, and only then reads
// the clock, seals a new secret with the webhook's id as its additional data and writes it under the sealer's key
// id: its sealed secret, key id, owner, state and last change, never its URL or kinds (M8 P2b spec §2.8). Another
// admin's new secret takes the webhook over (M8 design 3.6). It answers the webhook, its secret available, and the
// new secret, once: the plaintext Seal sealed, which the store never gets.
func TestANewSecret(t *testing.T) {
	w := newWorld()
	got, err := regenerate(t, w, hook)
	if err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "FindWebhook hook outside tx", "Authorize alice webhook.write acme outside tx", "Begin write", "ShareWorkspaceByID acme", "LockWebhook hook",
		"Authorize alice webhook.write acme", "Now", "Seal hook", "RegenerateSecret hook", "Commit write")
	want := changedByAlice(bobsHook())
	if !reflect.DeepEqual(got.View, app.View{Webhook: want, SecretAvailable: true}) {
		t.Errorf("answered %+v\nwant %+v", got.View, want)
	}
	wantSecret(t, got.Secret)
	if len(w.seals) != 1 || w.seals[0].id != hook || string(w.seals[0].plaintext) != got.Secret {
		t.Fatalf("seals %+v; want the answered secret sealed once with hook's id", w.seals)
	}
	if !reflect.DeepEqual(w.secrets, []app.NewSecret{newSecretOf(want, w.seals[0].sealed)}) || len(w.changes) != 0 {
		t.Errorf("wrote %+v, changes %+v; want %+v alone", w.secrets, w.changes, newSecretOf(want, w.seals[0].sealed))
	}
	if r := w.rows[hook]; !reflect.DeepEqual(r.webhook, want) || bytes.Contains(r.sealed, []byte(got.Secret)) || bytes.Equal(r.sealed, bobsSealed) {
		t.Errorf("stored %+v; want hook alice's, its new secret sealed", r)
	}
}

// A webhook sealed under an earlier signing key, its secret unavailable, has it available again once a new secret
// is sealed under the key now (M8 design 3.4): the key id written is the sealer's.
func TestANewSecretAfterTheSigningKeyChanged(t *testing.T) {
	w := newWorld()
	w.rows[hook].webhook.SecretKeyID = keyOld
	before, err := get(t, w, hook)
	if err != nil || before.SecretAvailable {
		t.Fatalf("got %+v, %v; want its secret unavailable", before, err)
	}
	got, err := regenerate(t, w, hook)
	if err != nil {
		t.Fatal(err)
	}
	if !got.SecretAvailable || got.SecretKeyID != keyNow || len(w.secrets) != 1 || w.secrets[0].KeyID != keyNow {
		t.Errorf("answered %+v, wrote %+v; want keyNow, its secret available", got.View, w.secrets)
	}
}

// A new secret turns on a webhook that was off because its secret no longer opened, its failures and the moment of
// the first cleared (M8 P2d spec §2.3); one off for another reason, or turned off, stays off as it was (M8 design 3.4,
// M8 P2b spec R6). The state written is it.
func TestANewSecretAndAWebhookOff(t *testing.T) {
	for _, tt := range []struct {
		reason domain.DisabledReason
		wantOn bool
	}{
		{domain.DisabledSecretUnavailable, true},
		{domain.DisabledOwnerNotAdmin, false},
		{domain.DisabledFailures, false},
		{"", false},
	} {
		t.Run(cmp.Or(string(tt.reason), "turned off"), func(t *testing.T) {
			w := newWorld()
			stored := &w.rows[hook].webhook
			stored.Active, stored.DisabledReason, stored.ConsecutiveFailures, stored.FailingSince = false, tt.reason, 4, &created
			if _, err := regenerate(t, w, hook); err != nil {
				t.Fatal(err)
			}
			want := app.NewSecret{Active: false, DisabledReason: tt.reason, ConsecutiveFailures: 4, FailingSince: &created}
			if tt.wantOn {
				want = app.NewSecret{Active: true}
			}
			got := w.secrets[0]
			if got.Active != want.Active || got.DisabledReason != want.DisabledReason || got.ConsecutiveFailures != want.ConsecutiveFailures ||
				got.FailingSince != want.FailingSince {
				t.Errorf("wrote %+v; want on %v, reason %q, failures %d since %v", got, want.Active, want.DisabledReason, want.ConsecutiveFailures,
					want.FailingSince)
			}
		})
	}
}

// Each new secret is drawn anew (crypto/rand), and each is sealed with the webhook's id.
func TestEachNewSecretIsItsOwn(t *testing.T) {
	w := newWorld()
	first, err := regenerate(t, w, hook)
	if err != nil {
		t.Fatal(err)
	}
	second, err := regenerate(t, w, hook)
	if err != nil {
		t.Fatal(err)
	}
	if first.Secret == second.Secret || len(w.seals) != 2 || w.seals[1].id != hook || bytes.Equal(w.seals[0].sealed, w.seals[1].sealed) {
		t.Errorf("secrets %q and %q, seals %+v; want two secrets, each sealed with hook's id", first.Secret, second.Secret, w.seals)
	}
}

// Every webhook a new secret cannot have is webhook.not_found, the one value, and a role the rule refuses is 403,
// before any lock (M8 P2b spec §2.8, R3); under the locks, a webhook deleted meanwhile, its workspace deleted or no
// longer seen is webhook.not_found and a demotion 403 (step 4). Nothing is sealed or written.
func TestTheRefusalsOfANewSecret(t *testing.T) {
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
			got, err := regenerate(t, w, hook)
			tt.want(t, err)
			if !reflect.DeepEqual(got, app.WithSecret{}) {
				t.Errorf("answered %+v", got)
			}
			wroteNothing(t, w)
			if called(w, "Begin ") != tt.locked {
				t.Errorf("calls %q; want a transaction begun %v", w.calls, tt.locked)
			}
			if r := w.rows[hook]; r != nil && (!bytes.Equal(r.sealed, bobsSealed) || r.webhook.OwnerID != bob) {
				t.Errorf("stored %+v; want bob's secret and owner", r)
			}
		})
	}
}

// The store's error is a new secret's answer, and it holds no secret: an error is logged.
func TestANewSecretsFailedWrite(t *testing.T) {
	w := newWorld()
	w.writeErr = errors.New("write failed")
	got, err := regenerate(t, w, hook)
	if !errors.Is(err, w.writeErr) || !reflect.DeepEqual(got, app.WithSecret{}) {
		t.Errorf("err = %v, answered %+v; want the store's and nothing", err, got)
	}
	if len(w.seals) != 1 {
		t.Fatalf("seals %+v; want one", w.seals)
	}
	holdsNoSecret(t, err, w.seals[0].plaintext)
	holdsNoSecret(t, err.Error(), w.seals[0].plaintext)
}
