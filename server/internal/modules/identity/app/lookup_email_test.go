package app_test

import (
	"context"
	"errors"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
)

// adminLookups run the administrator's commands that find an account by the
// address given, and check it no further than NormalizeEmail (M8 P5 spec §2.6
// item 7), with email on f: their answer.
var adminLookups = map[string]func(f *adminFixture, email string) error{
	"activate": func(f *adminFixture, email string) error {
		_, err := f.activate().Execute(context.Background(), email)
		return err
	},
	"deactivate": func(f *adminFixture, email string) error {
		_, err := f.deactivate(&fakeMemberships{log: f.log}).Execute(context.Background(), email)
		return err
	},
	"reset-password": func(f *adminFixture, email string) error {
		_, err := f.resetPassword().Execute(context.Background(), email, newPassword)
		return err
	},
	"set-email": func(f *adminFixture, email string) error {
		_, err := f.setEmail().Execute(context.Background(), email, "ab@xn--bcher-kva.de")
		return err
	},
}

// An address no account can have, as it is not UTF-8 or holds a NUL, which
// the database refuses to compare, is no account's: each command answers
// identity.account_not_found and looks nothing up (M8 P5 whole-branch review,
// M3).
func TestAdminCommandsLookNoAddressUpThatNoAccountCanHave(t *testing.T) {
	for name, run := range adminLookups {
		t.Run(name, func(t *testing.T) {
			for _, email := range []string{"ab@b\xfccher.de", "alice@corp.com\x00"} {
				f := newAdminFixture()
				if err := run(f, email); !errors.Is(err, domain.ErrAccountNotFound) || len(f.log.calls) != 0 {
					t.Errorf("%q = %v after calls %q, want identity.account_not_found and no call", email, err, f.log.calls)
				}
			}
		})
	}
}

// An address with a Unicode domain, which rule P refuses, is looked up as it
// is given, normalized: an account made before rule P may have one, and these
// commands are how the administrator reaches it (M8 P5 spec §2.6 item 7).
func TestAdminCommandsLookAUnicodeAddressUp(t *testing.T) {
	for name, run := range adminLookups {
		t.Run(name, func(t *testing.T) {
			f := newAdminFixture()
			f.store.email = "ab@bücher.de"
			if err := run(f, " AB@bücher.de "); err != nil || len(f.log.calls) == 0 || f.log.calls[0] != "lock ab@bücher.de" {
				t.Errorf("%v after calls %q, want the account found by its first call, lock ab@bücher.de", err, f.log.calls)
			}
		})
	}
}
