package postgresadapter

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres/gen"
)

func (s *Store) SaveChoice(ctx context.Context, id uuid.UUID, encrypted []byte, now, until time.Time) error {
	return s.queries(ctx).SaveChoice(ctx, gen.SaveChoiceParams{ID: id, Ciphertext: encrypted, CreatedAt: now, ExpiresAt: until})
}

// All candidates point at the same row. Only one caller may take its payload,
// including when two different selections race.
func (s *Store) ConsumeChoice(ctx context.Context, id uuid.UUID, now time.Time) ([]byte, error) {
	encrypted, err := s.queries(ctx).ConsumeChoice(ctx, gen.ConsumeChoiceParams{ID: id, Moment: now})
	return encrypted, unavailable(err)
}
