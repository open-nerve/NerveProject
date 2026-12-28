package app_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The administrator's deactivation takes no credential lock: it has no
// caller's credential to check again.
func (f *adminFixture) deactivate(memberships *fakeMemberships) *app.DeactivateByEmail {
	return app.NewDeactivateByEmail(app.DeactivateByEmailDeps{
		Accounts: f.store,
		Writes:   app.DeactivationDeps{Users: f.store, Profiles: f.store, Sessions: f.store, Memberships: memberships},
		Tx:       f.tx, Clock: clocktest.At(now), Logger: f.logger(),
	})
}

// deactivateByEmailCalls are the calls of `nerve users deactivate` of
// alice@corp.com, in order: the lock by the address, the account, its
// onboarding, its sessions, and last its memberships, at that address.
var deactivateByEmailCalls = []string{
	"lock alice@corp.com", "deactivate " + userID.String(), "reset onboarding of " + userID.String(),
	"revoke deactivated sessions of " + userID.String() + " but " + uuid.Nil().String(),
	"deactivate the memberships of " + userID.String() + " at alice@corp.com",
}

// `nerve users deactivate` locks the account by its normalized address and
// writes what the self-service deactivation writes, in the same order, the
// memberships of the account at that address, the one it locked (M2
// decision 3, design 3.17; M3 design 3.9).
func TestDeactivateByEmail(t *testing.T) {
	f := newAdminFixture()

	got, err := f.deactivate(&fakeMemberships{log: f.log}).Execute(context.Background(), " Alice@Corp.com ")

	if want := (app.DeactivateResult{Email: "alice@corp.com", Sessions: 1}); err != nil || got != want {
		t.Fatalf("Execute() = %+v, %v; want %+v", got, err, want)
	}
	if want := deactivateByEmailCalls; !slices.Equal(f.log.calls, want) || f.tx.Calls != 1 || !slices.Equal(f.store.writtenAt, []time.Time{now, now, now}) {
		t.Errorf("calls %q in %d transactions at %v; want %q in one at %v", f.log.calls, f.tx.Calls, f.store.writtenAt, want, now)
	}
	if logs := f.logs.String(); !strings.Contains(logs, `"msg":"account deactivated","user_id":"`+userID.String()+`","revoked_sessions":1,"by":"cli"`) {
		t.Errorf("logs = %s, want the deactivation with user_id and the sessions revoked, by cli", logs)
	}
}

func TestDeactivateByEmailOfAnUnknownAccount(t *testing.T) {
	f := newAdminFixture()

	_, err := f.deactivate(&fakeMemberships{log: f.log}).Execute(context.Background(), "carol@corp.com")

	if !errors.Is(err, domain.ErrAccountNotFound) || !slices.Equal(f.log.calls, []string{"lock carol@corp.com"}) || f.logs.Len() != 0 {
		t.Errorf("Execute() = %v after calls %q, logs %s; want identity.account_not_found after the lock alone", err, f.log.calls, f.logs.String())
	}
}

// A failed write fails the administrator's deactivation too, which is then
// not logged; so does the memberships' refusal or failure, as itself, out
// of the one transaction, as the caller's own: the command prints its detail. The
// calls are the command's up to the failing one, none after it, none tried
// again.
func TestDeactivateByEmailWhenAWriteFails(t *testing.T) {
	boom := errors.New("connection reset")
	f := newAdminFixture()
	f.store.revokeErr = boom // the revocation of the sessions, which then does not log its call
	before := sharedtest.Through(deactivateByEmailCalls, "reset onboarding")

	if _, err := f.deactivate(&fakeMemberships{log: f.log}).Execute(context.Background(), "alice@corp.com"); !errors.Is(err, boom) ||
		f.tx.Returned != err || f.logs.Len() != 0 || !slices.Equal(f.log.calls, before) {
		t.Errorf("Execute() = %v, its transaction's function returned %v, calls %q, logs %s; want %v, the same, after %q and "+
			"nothing logged", err, f.tx.Returned, f.log.calls, f.logs.String(), boom, before)
	}
	for _, want := range membershipsErrors {
		t.Run(want.Error(), func(t *testing.T) {
			f := newAdminFixture()
			_, err := f.deactivate(&fakeMemberships{log: f.log, err: want}).Execute(context.Background(), "alice@corp.com")
			if !errors.Is(err, want) || firstProblem(err) != firstProblem(want) || f.tx.Returned != err || f.logs.Len() != 0 ||
				!slices.Equal(f.log.calls, deactivateByEmailCalls) {
				t.Errorf("Execute() with the memberships failing = %v, its transaction's function returned %v, calls %q, logs %s; "+
					"want %v as itself, the same, after %q, and nothing logged", err, f.tx.Returned, f.log.calls, f.logs.String(), want,
					deactivateByEmailCalls)
			}
		})
	}
}
