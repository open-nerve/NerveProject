package app

import (
	"context"
	"errors"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// GetMeDeps are GetMe's collaborators.
type GetMeDeps struct {
	Users      UserReader
	Images     ImageReader
	Credential CredentialCheck
	ReadTx     shared.TxManager
	Clock      Clock
}

// GetMe reads the caller's account, its images signed: GET /api/v0/me.
type GetMe struct{ d GetMeDeps }

// NewGetMe returns the use case.
func NewGetMe(d GetMeDeps) *GetMe { return &GetMe{d: d} }

// Execute checks the caller's credential again and reads the account and its
// images in one read-only snapshot, without a row lock.
func (g *GetMe) Execute(ctx context.Context) (domain.User, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.User{}, err
	}
	var out domain.User
	err = g.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := g.d.Credential.CheckCaller(ctx, actor, g.d.Clock.Now()); err != nil {
			return err
		}
		u, err := g.d.Users.GetUser(ctx, actor.UserID)
		if errors.Is(err, ErrNotFound) {
			return shared.Unauthenticated()
		}
		if err != nil {
			return err
		}
		out, err = withProfileImages(ctx, g.d.Images, u)
		return err
	})
	if err != nil {
		return domain.User{}, err
	}
	return out, nil
}
