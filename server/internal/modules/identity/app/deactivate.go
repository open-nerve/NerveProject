package app

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeactivationDeps are what an account's deactivation writes through,
// whoever asks for it. Memberships is the workspace module's
// MembershipDeactivator.
type DeactivationDeps struct {
	Users       UserDeactivator
	Profiles    OnboardingResetter
	Sessions    SessionRevoker
	Memberships MembershipDeactivator
}

// deactivate writes in the global lock order (M2 design 3.5, 6.4; M3 design
// 3.6): the account inactive, its onboarding started over, every session
// revoked with reason deactivated, then its memberships ended and
// the invitations to email, its address under the lock, deleted (M3 design
// 3.9); it returns how many sessions. The password and the personal access
// tokens stay; authentication refuses the tokens while the account is
// inactive. Call it under the account row lock.
func (d DeactivationDeps) deactivate(ctx context.Context, id uuid.UUID, email string, now time.Time) (int, error) {
	if err := d.Users.DeactivateUser(ctx, id, now); err != nil {
		return 0, err
	}
	if err := d.Profiles.ResetOnboarding(ctx, id, now); err != nil {
		return 0, err
	}
	revoked, err := d.Sessions.RevokeSessions(ctx, id, uuid.Nil(), domain.RevokeDeactivated, now)
	if err != nil {
		return 0, err
	}
	if err := d.Memberships.DeactivateMemberships(ctx, id, email); err != nil {
		return 0, err
	}
	return revoked, d.Sessions.RevokeDelegations(ctx, id, now)
}

// DeactivateDeps are Deactivate's collaborators.
type DeactivateDeps struct {
	Lock   CredentialLock
	Writes DeactivationDeps
	Tx     shared.TxManager
	Clock  Clock
	Logger *slog.Logger
}

// Deactivate deactivates the caller's own account: POST
// /api/v0/me/deactivate. The caller may use any credential, a token too,
// and no password is asked for, as in Plane (M2 design 8.6).
type Deactivate struct {
	d DeactivateDeps
}

// NewDeactivate returns the use case.
func NewDeactivate(d DeactivateDeps) *Deactivate {
	return &Deactivate{d: d}
}

// Execute takes the credential lock, then writes as deactivate does, with
// the address the lock read.
func (u *Deactivate) Execute(ctx context.Context) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	now := u.d.Clock.Now()
	var revoked int
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		account, err := u.d.Lock.Lock(ctx, actor, now)
		if err != nil {
			return err
		}
		revoked, err = u.d.Writes.deactivate(ctx, actor.UserID, account.Email, now)
		return err
	})
	if err != nil {
		return err
	}
	u.d.Logger.InfoContext(ctx, "account deactivated", slog.String("user_id", actor.UserID.String()),
		slog.Int("revoked_sessions", revoked), slog.String("by", "self"))
	return nil
}
