package app

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// CredentialCheck judges again the credential a request authenticated with,
// as the caller's transaction sees it: under the account's lock for a write
// (CredentialLock), in its snapshot for a read that hands out signed URLs,
// which outlive the request.
type CredentialCheck struct {
	Sessions  SessionReader
	APITokens APITokenReader
}

// CheckCaller is nil while actor's credential is valid at now: its session
// unrevoked and unexpired, or its personal access token unrevoked and
// unexpired, and its account active. Otherwise it is 401 unauthorized; a
// failed read is returned as itself.
func (c CredentialCheck) CheckCaller(ctx context.Context, actor shared.Actor, now time.Time) error {
	// Delegations require the scope, target and version recheck, never a session fallback.
	if actor.GrantID != uuid.Nil() || actor.SessionID != uuid.Nil() && actor.APITokenID != uuid.Nil() {
		return shared.Unauthenticated()
	}
	if actor.APITokenID != uuid.Nil() {
		cred, err := c.APITokens.APITokenByID(ctx, actor.APITokenID)
		return tokenInvalid(cred, err, actor.UserID, now)
	}
	cred, err := c.Sessions.SessionCredential(ctx, actor.SessionID)
	return sessionInvalid(cred, err, actor.UserID, now)
}

// CredentialLock is the step that the account row lock protocol shares
// (M2 design 3.5): a transaction that issues or changes a credential with
// the caller's credential (creating a token, changing the password,
// deactivating) locks the account row first, then checks again, under the
// lock, that the caller's credential still holds. A concurrent reset that
// committed in between is seen here.
type CredentialLock struct {
	Locker CredentialLocker
	Check  CredentialCheck
}

// Lock locks actor's account row until the transaction ends and returns
// it, once the account is active and actor's credential valid at now
// (CredentialCheck). Otherwise it is 401 unauthorized. Call it first inside
// the transaction.
func (c CredentialLock) Lock(ctx context.Context, actor shared.Actor, now time.Time) (LockedAccount, error) {
	account, err := c.Locker.LockForCredentials(ctx, actor.UserID)
	switch {
	case errors.Is(err, ErrNotFound):
		return LockedAccount{}, unauthenticated(errUserUnknown)
	case err != nil:
		return LockedAccount{}, err
	case !account.Active:
		return LockedAccount{}, unauthenticated(errUserDeactivated)
	}
	if err := c.Check.CheckCaller(ctx, actor, now); err != nil {
		return LockedAccount{}, err
	}
	return account, nil
}
