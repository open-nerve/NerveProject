// Package authn implements the platform's httpserver.Authenticator with the
// identity module's authentication use case (M2 design 3.6).
package authn

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AuthenticateUseCase is app.Authenticate.
type AuthenticateUseCase interface {
	Execute(ctx context.Context, token string) (shared.Actor, error)
}

// Authenticator puts the request's actor in the context.
type Authenticator struct {
	uc AuthenticateUseCase
}

// New returns the authenticator over uc.
func New(uc AuthenticateUseCase) *Authenticator {
	return &Authenticator{uc: uc}
}

// Authenticate returns a context carrying the actor of token and the
// caller's rate-limit key: session:<id> for an access token, pat:<id> for a
// personal access token (M2 design 3.10). An invalid token is the use case's
// 401 *shared.Error; for an access token that is valid but for its expiry,
// that error also reports ExpiredCredential() true, so the platform's
// failure gate does not count it. Any other error passes through as an
// internal fault.
func (a *Authenticator) Authenticate(ctx context.Context, token string) (context.Context, string, error) {
	actor, err := a.uc.Execute(ctx, token)
	if errors.Is(err, app.ErrAccessTokenExpired) {
		return nil, "", expired{err}
	}
	if err != nil {
		return nil, "", err
	}
	// Only one native credential may cross the REST authentication boundary.
	if actor.UserID == uuid.Nil() || actor.GrantID != uuid.Nil() || (actor.APITokenID == uuid.Nil()) == (actor.SessionID == uuid.Nil()) {
		return nil, "", shared.Unauthenticated()
	}
	key := "session:" + actor.SessionID.String()
	if actor.APITokenID != uuid.Nil() {
		key = "pat:" + actor.APITokenID.String()
	}
	return shared.WithActor(ctx, actor), key, nil
}

// expired is the 401 of an expired access token: the client's cue to
// refresh (M2 design 3.6).
type expired struct{ error }

func (e expired) Unwrap() error { return e.error }

// ExpiredCredential tells the platform's failure gate to give the unit back.
func (expired) ExpiredCredential() bool { return true }
