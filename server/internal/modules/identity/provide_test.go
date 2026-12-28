package identity_test

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// rowLockedByAnother reports whether alice's account row is locked against
// FOR NO KEY UPDATE by another transaction: NOWAIT answers lock_not_available
// (55P03) at once instead of waiting.
func (a *account) rowLockedByAnother(t *testing.T) bool {
	t.Helper()
	return pgtest.RowWaits(t, a.pool, "users", a.id, "FOR NO KEY UPDATE")
}

// Provide's CredentialLock is M2's credential lock (M3 design 6.5, 6.6), and
// its CredentialCheck the lock's check alone: a valid session or personal
// access token passes either, and only the lock keeps the account row locked
// until the transaction ends, whether it answers the account or not; a session
// past its expiry at now, a revoked session, a revoked token, a deactivated
// account and an unknown one are 401 unauthorized; a failed read is its own
// error, not 401.
func TestProvidedCredentialLockAndCheck(t *testing.T) {
	a := newAccount(t, "hashed:Tr0ub4dor&3:s")
	ports := identity.Provide(a.pool)
	type ask func(context.Context, shared.Actor, time.Time) error
	asks := map[string]ask{"LockCaller": ports.CredentialLock.LockCaller, "CheckCaller": ports.CredentialCheck.CheckCaller,
		"LockCallerAccount": func(ctx context.Context, actor shared.Actor, now time.Time) error {
			state, err := ports.CredentialLock.LockCallerAccount(ctx, actor, now)
			want := app.AccountState{}
			if err == nil {
				want = app.AccountState{ID: a.id, Email: "alice@corp.com", Active: true}
			}
			if state != want {
				t.Errorf("LockCallerAccount() = %+v, %v; want %+v", state, err, want)
			}
			return err
		}}
	ctx, now := context.Background(), time.Now()
	session := shared.Actor{UserID: a.id, SessionID: a.session}
	pat := shared.Actor{UserID: a.id, APITokenID: uuid.NewV7()}
	if err := a.store.CreateAPIToken(ctx, app.NewAPIToken{ID: pat.APITokenID, UserID: a.id, TokenHash: make([]byte, 32), Label: "ci", Now: now}); err != nil {
		t.Fatal(err)
	}
	refused := func(why string, actor shared.Actor, now time.Time) {
		t.Helper()
		for name, ask := range asks {
			if err := ask(ctx, actor, now); !errors.Is(err, shared.Unauthenticated()) {
				t.Errorf("%s: %s() = %v, want 401 unauthorized", why, name, err)
			}
		}
	}

	for credential, actor := range map[string]shared.Actor{"a session": session, "a personal access token": pat} {
		for name, ask := range asks {
			var held bool
			err := a.tx.WithinTx(ctx, func(ctx context.Context) error {
				if err := ask(ctx, actor, now); err != nil {
					return err
				}
				held = a.rowLockedByAnother(t)
				return nil
			})
			if err != nil || held != (name != "CheckCaller") || a.rowLockedByAnother(t) {
				t.Errorf("%s: %s() = %v, row held %v; want the row locked by the lock alone, until the transaction ended", credential, name, err, held)
			}
		}
	}
	refused("a session past its expiry", session, now.Add(time.Hour))
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	for name, ask := range asks {
		if err := ask(cancelled, session, now); !errors.Is(err, context.Canceled) || errors.Is(err, shared.Unauthenticated()) {
			t.Errorf("a failed read: %s() = %v, want the store's error unchanged", name, err)
		}
	}

	if _, err := a.store.RevokeAPIToken(ctx, pat.APITokenID, a.id, now); err != nil {
		t.Fatal(err)
	}
	refused("a revoked token", pat, now)
	if _, err := a.store.RevokeSessions(ctx, a.id, uuid.Nil(), domain.RevokePasswordReset, now); err != nil {
		t.Fatal(err)
	}
	refused("a revoked session", session, now)
	live := shared.Actor{UserID: a.id, SessionID: uuid.NewV7()}
	if err := a.store.CreateSession(ctx, app.NewSession{ID: live.SessionID, UserID: a.id, TokenHash: make([]byte, 32),
		ExpiresAt: now.Add(time.Hour), Now: now}); err != nil {
		t.Fatal(err)
	}
	if err := a.store.DeactivateUser(ctx, a.id, now); err != nil {
		t.Fatal(err)
	}
	refused("a deactivated account", live, now)
	refused("an unknown account", shared.Actor{UserID: uuid.NewV7(), SessionID: live.SessionID}, now)
}
