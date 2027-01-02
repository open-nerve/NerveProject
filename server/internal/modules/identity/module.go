// Package identity is the accounts module (M2 design 3.3, 6.2): accounts,
// profiles, sessions and personal access tokens. It brings registration,
// login, refresh, logout, the caller's account, preferences and tokens, the
// authentication every other operation goes through, and the job that
// deletes the expired sessions.
package identity

import (
	"context"
	"crypto/rand"
	"fmt"
	"log/slog"
	"time"

	argon2adapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/argon2"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/authn"
	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http"
	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/signing"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// SignupInvitation is the invitation a registration names, as SignupPolicy
// is asked about it (M3 design 3.8).
type SignupInvitation = app.SignupInvitation

// Deps are what bootstrap builds for the module.
type Deps struct {
	Delegation    DelegationConfig
	ImageBindings app.ImageBindings
	Images        app.ImageReader
	// Ports are Provide's.
	Ports Provided
	Tx    shared.TxManager
	// ReadTx supplies GetMe's read-only snapshot transactions, each its own.
	ReadTx shared.TxManager
	Clock  app.Clock
	Logger *slog.Logger
	// SignupPolicy is auth.signup_enabled (M2 decision 2) and, while that is
	// off, the check of the invitation a registration names (M3 design
	// 3.8).
	SignupPolicy app.SignupPolicy
	// Memberships is workspace's Deactivator: deactivateMe ends the
	// account's memberships through it (M3 design 3.9, 6.6 step 6).
	Memberships app.MembershipDeactivator
	// Keys are the signing key, as LoadKeys loaded it.
	Keys            *Keys
	AccessTokenTTL  time.Duration
	SessionTTL      time.Duration
	RefreshDeadline time.Duration // auth.refresh_deadline
	// SessionCleanupInterval is auth.session_cleanup_interval.
	SessionCleanupInterval time.Duration
	Password               PasswordHashing
	RateLimits             RateLimits
}

// PasswordHashing is auth.password: argon2id's parameters and the limits on
// concurrent hashes (M2 design 3.8). RateLimits are the module's own buckets,
// on the limiter they belong to (M2 design 3.10).
type (
	PasswordHashing = argon2adapter.Params
	RateLimits      = httpadapter.Limits
)

// Module is the wired identity module.
type Module struct {
	delegations    *Delegations
	clients        *Clients
	clientBindings app.ClientBindings
	uc             httpadapter.UseCases
	settings       httpadapter.Settings
	authenticator  *authn.Authenticator
	jobs           []jobs.Job
}

// New wires the module.
func New(d Deps) (*Module, error) {
	refreshMAC, err := d.Keys.signing.MAC(signing.PurposeRefreshToken)
	if err != nil {
		return nil, err
	}
	hasher := argon2adapter.New(d.Password, d.Logger)
	// Login verifies an unknown address against this, so that it takes as
	// long as a known one (M2 design 3.9).
	dummy, err := hasher.Hash(context.Background(), rand.Text())
	if err != nil {
		return nil, fmt.Errorf("hash the dummy password: %w", err)
	}
	rules := domain.NewPasswordRules()
	store := d.Ports.store
	lock := credentialLock(store)
	tokens := signing.NewAccessTokens(d.Keys.signing)
	issuance := app.Issuance{
		Tokens:     tokens,
		MAC:        refreshMAC,
		AccessTTL:  d.AccessTokenTTL,
		SessionTTL: d.SessionTTL,
	}
	dc := d.Delegation
	authority := &app.Delegations{Issuer: dc.Issuer, Enabled: dc.Enabled, Clients: dc.Clients, Targets: dc.Targets, Audit: dc.Audit, Reviews: dc.Reviews,
		Store: store, Accounts: store, Profiles: store, Hasher: hasher, Lock: lock, Tx: d.Tx, Clock: d.Clock}
	return &Module{clients: dc.Clients, delegations: authority, clientBindings: store,
		uc: httpadapter.UseCases{
			Register: app.NewRegister(app.RegisterDeps{
				Policy: d.SignupPolicy, Rules: rules, Hasher: hasher, Tx: d.Tx,
				Users: store, Profiles: store, Sessions: store, Issuance: issuance, Clock: d.Clock, Logger: d.Logger,
			}),
			Login: app.NewLogin(app.LoginDeps{
				Accounts: store, Locker: store, Passwords: store, Sessions: store, Hasher: hasher, Tx: d.Tx,
				Issuance: issuance, Clock: d.Clock, Logger: d.Logger, DummyHash: dummy,
			}),
			Refresh:  app.NewRefresh(app.RefreshDeps{Sessions: store, Tx: d.Tx, Issuance: issuance, Clock: d.Clock, Logger: d.Logger}),
			Logout:   app.NewLogout(store, d.Tx, d.Clock, d.Logger),
			GetMe:    app.NewGetMe(app.GetMeDeps{Users: store, Images: d.Images, Credential: credentialCheck(store), ReadTx: d.ReadTx, Clock: d.Clock}),
			UpdateMe: app.NewUpdateMe(app.UpdateMeDeps{Users: store, Bindings: d.ImageBindings, Images: d.Images, Lock: lock, Tx: d.Tx, Clock: d.Clock}),
			ChangePassword: app.NewChangePassword(app.ChangePasswordDeps{
				Accounts: store, Lock: lock, Passwords: store, Sessions: store, Hasher: hasher,
				Rules: rules, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger,
			}),
			Deactivate: app.NewDeactivate(app.DeactivateDeps{
				Lock:   lock,
				Writes: app.DeactivationDeps{Users: store, Profiles: store, Sessions: store, Memberships: d.Memberships},
				Tx:     d.Tx, Clock: d.Clock, Logger: d.Logger,
			}),
			GetProfile:    app.NewGetProfile(store),
			UpdateProfile: app.NewUpdateProfile(store, d.Tx, d.Clock),
			ListAPITokens: app.NewListAPITokens(store),
			CreateAPIToken: app.NewCreateAPIToken(app.CreateAPITokenDeps{
				Lock: lock, Tokens: store, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger,
			}),
			RevokeAPIToken: app.NewRevokeAPIToken(store, d.Tx, d.Clock, d.Logger),
		},
		settings: httpadapter.Settings{
			Connections: authority, Issuer: dc.Issuer,
			Limits:          d.RateLimits,
			RefreshDeadline: d.RefreshDeadline,
			Logger:          d.Logger,
		},
		authenticator: authn.New(app.NewAuthenticate(app.AuthenticateDeps{
			AccessTokens: tokens, Sessions: store, APITokens: store, Touch: store, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger,
		})),
		jobs: []jobs.Job{
			riveradapter.CleanupJob(app.NewCleanupSessions(store, d.Clock, d.Logger), d.SessionCleanupInterval),
		},
	}, nil
}

// PublicOperations are the module's routes that need no token.
func (m *Module) PublicOperations() []string {
	return httpadapter.PublicOperations()
}

// Authenticator checks the bearer token of every non-public operation.
func (m *Module) Authenticator() httpserver.Authenticator {
	return m.authenticator
}

// Jobs are the module's background jobs, for platform/jobs to run.
func (m *Module) Jobs() []jobs.Job {
	return m.jobs
}

// Register mounts the module's API on router behind api's middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc, m.settings)
}
