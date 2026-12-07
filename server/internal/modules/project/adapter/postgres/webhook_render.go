package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
)

// WebhookProjectRow reads the project id as a webhook render decides on it
// for reader (M8 P2c spec 2.9, R7), deleted or not, in the transaction ctx
// carries; found is false when it is not there.
func (s *Store) WebhookProjectRow(ctx context.Context, id, reader uuid.UUID) (app.WebhookRow, bool, error) {
	r, err := s.queries(ctx).WebhookProjectRow(ctx, gen.WebhookProjectRowParams{ID: id, Reader: reader})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.WebhookRow{}, false, nil
	case err != nil:
		return app.WebhookRow{}, false, fmt.Errorf("read project %s for a webhook: %w", id, err)
	}
	return app.WebhookRow{WorkspaceID: r.WorkspaceID, Public: domain.Network(r.Network) == domain.NetworkPublic, Deleted: r.Deleted,
		MemberAtDeletion: r.MemberAtDeletion}, true, nil
}
