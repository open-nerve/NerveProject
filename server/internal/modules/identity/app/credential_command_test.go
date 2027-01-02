package app

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type commandAccount struct{}

func (commandAccount) LockForCredentials(context.Context, uuid.UUID) (LockedAccount, error) {
	return LockedAccount{Active: true}, nil
}
func TestDelegatedCallerRequiresAuthenticatedCommand(t *testing.T) {
	t.Parallel()
	actor := shared.Actor{UserID: uuid.NewV7(), GrantID: uuid.NewV7()}
	lock := CredentialLock{Locker: commandAccount{}}
	d := &Delegations{}
	access := DelegatedAccess{Grant: DelegatedGrant{ID: actor.GrantID, UserID: actor.UserID}}
	bound := d.CommandContext(t.Context(), access)
	for _, v := range []struct {
		ctx context.Context
		a   shared.Actor
	}{
		{t.Context(), actor},
		{bound, shared.Actor{UserID: actor.UserID, GrantID: uuid.NewV7()}},
		{bound, shared.Actor{UserID: uuid.NewV7(), GrantID: actor.GrantID}},
		{bound, shared.Actor{UserID: actor.UserID, GrantID: actor.GrantID, SessionID: uuid.NewV7()}},
		{bound, shared.Actor{UserID: actor.UserID, GrantID: actor.GrantID, APITokenID: uuid.NewV7()}},
	} {
		if _, err := lock.Lock(v.ctx, v.a, time.Now()); err == nil {
			t.Fatal("unbound or mixed credential")
		}
		if err := lock.Check.CheckCaller(v.ctx, v.a, time.Now()); err == nil {
			t.Fatal("delegation used as a native session")
		}
	}
}
