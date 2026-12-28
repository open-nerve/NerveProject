package identity

import (
	"log/slog"

	argon2adapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/argon2"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AdminDeps are what the server administrator's commands need: Provide's,
// the password hashing and the deactivation's MembershipDeactivator, and
// no signing key, rate limit or sign-up policy (M2 design 3.17, M3 design
// 6.6).
type AdminDeps struct {
	Ports    Provided
	Tx       shared.TxManager
	Clock    app.Clock
	Logger   *slog.Logger
	Password PasswordHashing
	// Memberships is workspace's Deactivator, which `nerve users
	// deactivate` ends the account's memberships through (M3 design 3.9).
	Memberships app.MembershipDeactivator
}

// Admin is the server administrator's use cases, behind `nerve users`
// (M2 design 3.17). Deactivation writes what the API's own does
// (app.DeactivationDeps).
type Admin struct {
	CreateUser    *app.CreateUser
	ResetPassword *app.ResetPassword
	SetEmail      *app.SetEmail
	Deactivate    *app.DeactivateByEmail
	Activate      *app.Activate
}

// NewAdmin wires the administrator's use cases alone: the
// command line builds no HTTP server and no jobs client, so it is the
// module's own minimal composition, not New's.
func NewAdmin(d AdminDeps) *Admin {
	hasher := argon2adapter.New(d.Password, d.Logger)
	rules := domain.NewPasswordRules()
	store := d.Ports.store
	return &Admin{
		CreateUser: app.NewCreateUser(app.CreateUserDeps{
			Rules: rules, Hasher: hasher, Tx: d.Tx, Users: store, Profiles: store, Clock: d.Clock, Logger: d.Logger,
		}),
		ResetPassword: app.NewResetPassword(app.ResetPasswordDeps{
			Accounts: store, Passwords: store, Sessions: store, APITokens: store, Hasher: hasher,
			Rules: rules, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger,
		}),
		SetEmail: app.NewSetEmail(app.SetEmailDeps{
			Accounts: store, Users: store, Sessions: store, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger,
		}),
		Deactivate: app.NewDeactivateByEmail(app.DeactivateByEmailDeps{
			Accounts: store,
			Writes:   app.DeactivationDeps{Users: store, Profiles: store, Sessions: store, Memberships: d.Memberships},
			Tx:       d.Tx, Clock: d.Clock, Logger: d.Logger,
		}),
		Activate: app.NewActivate(app.ActivateDeps{
			Accounts: store, Users: store, APITokens: store, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger,
		}),
	}
}
