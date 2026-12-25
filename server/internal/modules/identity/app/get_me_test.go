package app_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestGetMe(t *testing.T) {
	want := domain.User{ID: userID, Email: "alice@corp.com", DisplayName: "alice", Timezone: "UTC", CreatedAt: now}
	store := &fakeStore{getUser: want}
	uc := getMe(store)
	ctx := shared.WithActor(context.Background(), shared.Actor{UserID: userID, SessionID: sessionID})

	got, err := uc.Execute(ctx)

	if err != nil || got != want {
		t.Errorf("Execute() = %+v, %v; want %+v", got, err, want)
	}
	if len(store.getUserIDs) != 1 || store.getUserIDs[0] != userID {
		t.Errorf("accounts looked up = %v, want one lookup of the actor's %v", store.getUserIDs, userID)
	}
}

func TestGetMeIsUnauthenticated(t *testing.T) {
	authed := shared.WithActor(context.Background(), shared.Actor{UserID: userID})
	tests := []struct {
		name  string
		ctx   context.Context
		store *fakeStore
	}{
		{"without an actor", context.Background(), &fakeStore{}},
		{"when the account is gone", authed, &fakeStore{getUserErr: app.ErrNotFound}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := getMe(tt.store).Execute(tt.ctx)
			if !errors.Is(err, shared.Unauthenticated()) {
				t.Errorf("Execute() = %v, want 401 unauthorized", err)
			}
		})
	}
}

// The credential, a session's or a token's, is checked again and the account
// and its images are read in one transaction, without the account's lock.
func TestGetMeReadsInOneTransactionWithoutALock(t *testing.T) {
	avatar := uuid.NewV7()
	for name, tt := range map[string]struct {
		actor shared.Actor
		check string
	}{
		"a session": {sessionActor, "session " + sessionID.String()},
		"a token":   {tokenActor, "token " + tokenID.String()},
	} {
		t.Run(name, func(t *testing.T) {
			f := newCredentialFixture()
			p := &profileImagePorts{fakeAccount: aliceAccount(), log: f.log}
			p.user.AvatarAssetID = &avatar
			uc := app.NewGetMe(app.GetMeDeps{Users: p, Images: p, Credential: f.check(), ReadTx: f.tx, Clock: clocktest.At(now)})

			got, err := uc.Execute(shared.WithActor(t.Context(), tt.actor))

			if err != nil || got.Avatar == nil || got.Avatar.URL != "signed "+avatar.String() {
				t.Fatalf("Execute() = %+v, %v; want the account with its avatar signed", got, err)
			}
			if want := []string{tt.check, "profile", "images read"}; !slices.Equal(f.log.calls, want) || f.tx.calls != 1 {
				t.Errorf("calls = %q in %d transactions, want %q in one", f.log.calls, f.tx.calls, want)
			}
		})
	}
}

// A credential that ended since the request was authenticated, as the
// snapshot shows it, reads nothing and has nothing signed.
func TestGetMeRefusesACredentialThatHasEnded(t *testing.T) {
	for name, tt := range map[string]struct {
		actor shared.Actor
		end   func(*credentialFixture)
	}{
		"session revoked":               {sessionActor, func(f *credentialFixture) { f.creds.session.Revoked = true }},
		"session's account deactivated": {sessionActor, func(f *credentialFixture) { f.creds.session.UserActive = false }},
		"token revoked":                 {tokenActor, func(f *credentialFixture) { f.tokens.credential.Revoked = true }},
		"token's account deactivated":   {tokenActor, func(f *credentialFixture) { f.tokens.credential.UserActive = false }},
	} {
		t.Run(name, func(t *testing.T) {
			f := newCredentialFixture()
			tt.end(f)
			p := &profileImagePorts{fakeAccount: aliceAccount(), log: f.log}
			uc := app.NewGetMe(app.GetMeDeps{Users: p, Images: p, Credential: f.check(), ReadTx: f.tx, Clock: clocktest.At(now)})

			got, err := uc.Execute(shared.WithActor(t.Context(), tt.actor))

			if !errors.Is(err, shared.Unauthenticated()) || got != (domain.User{}) || len(f.log.calls) != 1 {
				t.Errorf("Execute() = %+v, %v after %q; want 401 after the credential alone", got, err, f.log.calls)
			}
		})
	}
}
