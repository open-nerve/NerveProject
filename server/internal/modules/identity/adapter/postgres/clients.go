package postgresadapter

import (
	"context"
	"errors"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

func (s *Store) RegisterOAuthClient(ctx context.Context, c app.ClientRegistration, at time.Time) error {
	n, err := s.queries(ctx).RegisterOAuthClient(ctx, gen.RegisterOAuthClientParams{ID: c.ID, Name: c.Name, RedirectUris: c.RedirectURIs, Scopes: c.Scopes, CreatedAt: at})
	if err != nil {
		return err
	}
	if n != 1 {
		return errors.New("dynamic registration limit reached")
	}
	return nil
}

func (s *Store) RegisteredOAuthClient(ctx context.Context, id string) (app.ClientRegistration, error) {
	row, err := s.queries(ctx).RegisteredOAuthClient(ctx, id)
	if err != nil {
		return app.ClientRegistration{}, notFound(err)
	}
	return app.ClientRegistration{ID: row.ID, Name: row.Name, Method: "none", RedirectURIs: row.RedirectUris, Scopes: row.Scopes,
		Native: false, Multiple: false, SecretSHA256: ""}, nil
}
