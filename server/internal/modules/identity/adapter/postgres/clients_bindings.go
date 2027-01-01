package postgresadapter

import (
	"context"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

func (s *Store) ActiveClientBindings(ctx context.Context, issuer string, at time.Time) ([]app.ClientBinding, error) {
	rows, err := s.queries(ctx).ActiveClientBindings(ctx, gen.ActiveClientBindingsParams{Issuer: issuer, AtTime: at})
	if err != nil {
		return nil, err
	}
	result := make([]app.ClientBinding, len(rows))
	for i, v := range rows {
		result[i] = app.ClientBinding{ID: v.ClientID, Digest: v.ClientDigest}
	}
	return result, nil
}

func (s *Store) RetireClientBinding(ctx context.Context, issuer string, b app.ClientBinding, at time.Time) ([]app.RetiredConnection, error) {
	q := s.queries(ctx)
	// Consume pending decisions first. Their proofs bind the original
	// interaction, so they can never be consumed after this transaction.
	if err := q.RetireClientInteractions(ctx, gen.RetireClientInteractionsParams{AtTime: &at, Issuer: issuer, ClientID: b.ID, ClientDigest: b.Digest}); err != nil {
		return nil, err
	}
	rows, err := q.RetireClientGrants(ctx, gen.RetireClientGrantsParams{AtTime: &at, Issuer: issuer, ClientID: b.ID, ClientDigest: b.Digest})
	if err != nil {
		return nil, err
	}
	result := make([]app.RetiredConnection, len(rows))
	for i, row := range rows {
		result[i] = app.RetiredConnection{UserID: row.UserID, ConnectionID: row.ConnectionID}
	}
	return result, nil
}
