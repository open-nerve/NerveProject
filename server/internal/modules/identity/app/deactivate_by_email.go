package app

import (
	"context"
	"log/slog"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeactivateByEmailDeps are DeactivateByEmail's collaborators.
type DeactivateByEmailDeps struct {
	Accounts AccountLocker
	Writes   DeactivationDeps
	Tx       shared.TxManager
	Clock    Clock
	Logger   *slog.Logger
}

// DeactivateByEmail deactivates an account the server's administrator names
// by its address: `nerve users deactivate` (M2 decision 3).
type DeactivateByEmail struct {
	d DeactivateByEmailDeps
}

// NewDeactivateByEmail returns the use case.
func NewDeactivateByEmail(d DeactivateByEmailDeps) *DeactivateByEmail {
	return &DeactivateByEmail{d: d}
}

// DeactivateResult is the account's address and how many sessions the
// deactivation revoked.
type DeactivateResult struct {
	Email    string // normalized
	Sessions int
}

// Execute locks the account row by the address (identity.account_not_found),
// then writes as deactivate does, with that address, the row's under the
// lock.
func (u *DeactivateByEmail) Execute(ctx context.Context, email string) (DeactivateResult, error) {
	email = shared.NormalizeEmail(email)
	now := u.d.Clock.Now()
	result := DeactivateResult{Email: email}
	var id uuid.UUID
	err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		if id, err = lockAccount(ctx, u.d.Accounts, email); err != nil {
			return err
		}
		result.Sessions, err = u.d.Writes.deactivate(ctx, id, email, now)
		return err
	})
	if err != nil {
		return DeactivateResult{}, err
	}
	u.d.Logger.InfoContext(ctx, "account deactivated", slog.String("user_id", id.String()),
		slog.Int("revoked_sessions", result.Sessions), slog.String("by", byCLI))
	return result, nil
}
