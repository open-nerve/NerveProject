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
	if actor.GrantID != uuid.Nil() {
		if err := checkCommandCredential(ctx, actor); err != nil {
			return LockedAccount{}, err
		}
		return account, nil
	}
	if err := c.Check.CheckCaller(ctx, actor, now); err != nil {
		return LockedAccount{}, err
	}
	return account, nil
}

// A bare grant ID is not a credential. Only bootstrap binds a previously
// authenticated delegation to an approved native command. Account locking
// stays first. The business hook subsequently protects the membership
// generations, browser, grant and lease under the native write locks.
type commandKey struct{}
type commandCredential struct {
	service *Delegations
	access  DelegatedAccess
}

func (s *Delegations) CommandContext(ctx context.Context, a DelegatedAccess) context.Context {
	return context.WithValue(ctx, commandKey{}, commandCredential{s, a})
}

func checkCommandCredential(ctx context.Context, a shared.Actor) error {
	c, ok := ctx.Value(commandKey{}).(commandCredential)
	if !ok || c.service == nil || a != c.access.Actor() || a.UserID == uuid.Nil() || a.GrantID == uuid.Nil() {
		return shared.Unauthenticated()
	}
	if _, err := c.service.RevalidateRead(ctx, c.access); err != nil {
		if IsInvalidGrant(err) {
			return shared.Unauthenticated()
		}
		// This lookup validates the credential, not the submitted business
		// change. A dependency failure must not invalidate a resumable plan.
		var problem *shared.Error
		if errors.As(err, &problem) && problem.Kind != shared.KindUnavailable && problem.Kind != shared.KindRateLimited {
			return shared.ServerBusy(time.Second)
		}
		return err
	}
	return nil
}
