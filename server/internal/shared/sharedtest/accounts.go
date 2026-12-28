package sharedtest

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Accounts authenticates the requests of a handlers' test: an account's name
// is its token, of a session of its own.
type Accounts map[string]uuid.UUID

func (a Accounts) Authenticate(ctx context.Context, token string) (context.Context, string, error) {
	id, ok := a[token]
	if !ok {
		return nil, "", shared.Unauthenticated()
	}
	return shared.WithActor(ctx, shared.Actor{UserID: id, SessionID: uuid.NewV7()}), "session:" + token, nil
}

// Caller is the name of the account that ctx carries, "nobody" when it
// carries none.
func (a Accounts) Caller(ctx context.Context) string {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return "nobody"
	}
	for name, id := range a {
		if id == actor.UserID {
			return name
		}
	}
	return "someone else"
}
