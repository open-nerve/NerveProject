package app_test

import (
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// adminAccountLookups run the server administrator's commands of the
// workspace module that find an account by the address given, and check it no
// further than NormalizeEmail (M8 P5 spec §2.6 item 7), with email, alice's,
// bob's and carol's accounts and held: their calls and their answer.
var adminAccountLookups = map[string]func(t *testing.T, email string, held ...app.AccountState) ([]string, error){
	"workspaces create": func(t *testing.T, email string, held ...app.AccountState) ([]string, error) {
		uc, f := newCreate(false)
		f.accounts.accounts = append(f.accounts.accounts, held...)
		_, err := uc.ExecuteForAdmin(t.Context(), email, domain.NewWorkspace{Name: "Acme", Slug: "acme"})
		return f.log.calls, err
	},
	"members reactivate": func(t *testing.T, email string, held ...app.AccountState) ([]string, error) {
		uc, f := newReactivate()
		f.accounts.accounts = append(f.accounts.accounts, held...)
		_, err := uc.Execute(t.Context(), "acme", email)
		return f.log.calls, err
	},
}

// An address no account can have, as it is not UTF-8 or holds a NUL, which
// the database refuses to compare, is no account's: each command answers
// workspace.account_not_found and looks nothing up (M8 P5 whole-branch review,
// M3).
func TestAdminCommandsLookNoAddressUpThatNoAccountCanHave(t *testing.T) {
	for name, run := range adminAccountLookups {
		t.Run(name, func(t *testing.T) {
			for _, email := range []string{"ab@b\xfccher.de", "alice@corp.com\x00"} {
				calls, err := run(t, email)
				if !errors.Is(err, domain.ErrAccountNotFound) {
					t.Errorf("%q = %v, want workspace.account_not_found", email, err)
				}
				lockPath.WantGotTo(t, calls, "Begin")
			}
		})
	}
}

// An address with a Unicode domain, which rule P refuses, is looked up as it
// is given, normalized: an account made before rule P may have one, and these
// commands are how the administrator reaches it (M8 P5 spec §2.6 item 7).
func TestAdminCommandsLookAUnicodeAddressUp(t *testing.T) {
	dora := app.AccountState{ID: uuid.NewV7(), Email: "ab@bücher.de", Active: true}
	for name, run := range adminAccountLookups {
		t.Run(name, func(t *testing.T) {
			calls, err := run(t, " AB@bücher.de ", dora)
			if errors.Is(err, domain.ErrAccountNotFound) {
				t.Errorf("%v, want the account found", err)
			}
			sharedtest.WantOrder(t, calls, "Begin", "ShareAccountByEmail ab@bücher.de")
		})
	}
}
