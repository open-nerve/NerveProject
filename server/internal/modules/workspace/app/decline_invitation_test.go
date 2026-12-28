package app_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func (f *invitationsFixture) decline() *app.DeclineWorkspaceInvitation {
	return app.NewDeclineWorkspaceInvitation(app.DeclineInvitationDeps{Accounts: f.accounts, Invitations: f.invitations, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}, MAC: f.mac})
}

// Declining records the answer after the account's lock, the workspace's
// FOR SHARE and the invitation's lock, in one transaction (M3 design 3.8,
// 3.6): an active member's invitation as anyone else's; no membership is
// read or written, and the invitation stays.
func TestDeclineWorkspaceInvitation(t *testing.T) {
	for _, tt := range []struct {
		user app.AccountState
		inv  domain.Invitation
	}{{frank, frankToAcme}, {bob, invitationTo(bob, beta, shared.RoleAdmin)}} {
		t.Run(tt.inv.Email, func(t *testing.T) {
			f := responding(frankToAcme, tt.inv)
			err := f.decline().Execute(as(tt.user), tt.inv.ID, tokenOf(f.mac, tt.inv.ID))
			wantCalls := append(answering(tt.user, tt.inv, "ShareWorkspace"),
				fmt.Sprintf("DeclineInvitation %s by %s at %s", tt.inv.ID, tt.user.ID, clockNow.Format(time.RFC3339Nano)))
			if err != nil || f.tx.Calls != 1 {
				t.Errorf("Execute() = %v in %d transactions; want nil in one", err, f.tx.Calls)
			}
			sharedtest.WantWrites(t, f.log.calls, wantCalls...)
		})
	}
}

// Declining refuses as accepting does (responseRefusals, responseFailures),
// under the workspace's FOR SHARE; a failed write is itself. Without a
// caller it is 401 and nothing is read.
func TestDeclineWorkspaceInvitationRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	check := func(t *testing.T, tt responseRefusal, steps ...string) {
		t.Helper()
		f := responding(frankToAcme)
		if tt.set != nil {
			tt.set(f)
		}
		err := f.decline().Execute(as(tt.user), tt.id, tokenOf(f.mac, tt.id))
		var se *shared.Error
		if !errors.Is(err, tt.want) || (tt.want == failure && errors.As(err, &se)) {
			t.Errorf("Execute() = %v, want %v", err, tt.want)
		}
		lockPath.WantGotTo(t, f.log.calls, steps...)
	}
	for _, tt := range append(responseRefusals(), responseFailures(failure)...) {
		t.Run(tt.name, func(t *testing.T) { check(t, tt, underTheLock...) })
	}
	t.Run("the write failed", func(t *testing.T) {
		check(t, responseRefusal{"", frank, frankToAcme.ID, func(f *invitationsFixture) { f.invitations.failing = map[string]error{"DeclineInvitation": failure} },
			failure}, append(answering(frank, frankToAcme, "ShareWorkspace"), "DeclineInvitation "+frankToAcme.ID.String())...)
	})
	f := responding(frankToAcme)
	if err := f.decline().Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, carolToAcme.ID)); !errors.Is(err, domain.ErrInvitationNotFound) {
		t.Errorf("Execute() with another invitation's token = %v, want %v", err, domain.ErrInvitationNotFound)
	}
	lockPath.WantGotTo(t, f.log.calls, "Verify")
	f = responding(frankToAcme)
	if err := f.decline().Execute(context.Background(), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID)); !errors.Is(err, shared.Unauthenticated()) ||
		len(f.log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and nothing", err, f.log.calls)
	}
}
