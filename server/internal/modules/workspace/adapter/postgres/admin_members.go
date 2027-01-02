package postgresadapter

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
)

// Include the persisted revision so changing a role and later restoring
// the original value does not silently satisfy an old approval.
func (s *Store) InvitationRevision(ctx context.Context, id uuid.UUID) (domain.Invitation, time.Time, error) {
	r, err := s.queries(ctx).InvitationByID(ctx, id)
	if err != nil {
		return domain.Invitation{}, time.Time{}, notFound(err)
	}
	return invitation(r), r.UpdatedAt, nil
}
