package identity

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AccountLabel never resolves signed image URLs or returns an email.
func (p Provided) AccountLabel(ctx context.Context) (string, string, error) {
	a, err := shared.RequireActor(ctx)
	if err != nil {
		return "", "", err
	}
	user, err := p.store.GetUser(ctx, a.UserID)
	if err != nil {
		return "", "", err
	}
	return user.DisplayName, user.Timezone, nil
}
