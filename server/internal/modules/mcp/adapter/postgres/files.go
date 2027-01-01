package postgresadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func (s *Store) ReserveFile(ctx context.Context, f app.FileReservation) error {
	q, err := inTx(ctx)
	if err != nil {
		return err
	}
	if f.OperationID == uuid.Nil() || f.TargetID == uuid.Nil() || f.CandidateID == uuid.Nil() || f.LeaseUntil.IsZero() {
		return app.ErrOperationState
	}
	return q.ReserveMCPFile(ctx, gen.ReserveMCPFileParams(f))
}
func (s *Store) ReservedFile(ctx context.Context, id uuid.UUID) (app.FileReservation, error) {
	v, err := s.queries(ctx).GetMCPFile(ctx, id)
	if err != nil {
		return app.FileReservation{}, unavailable(err)
	}
	return app.FileReservation(v), nil
}
