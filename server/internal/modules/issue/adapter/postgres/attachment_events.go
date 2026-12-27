package postgresadapter

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// AttachmentIssue reads the work item an attachment's change is of
// (app.AttachmentChangeStore), in the change's transaction, which it requires:
// without one, what the subscriber then writes would be kept by halves.
func (s *Store) AttachmentIssue(ctx context.Context, id uuid.UUID) (domain.Issue, bool, error) {
	if _, ok := postgres.Tx(ctx); !ok {
		return domain.Issue{}, false, errors.New("attachment change requires a transaction")
	}
	return s.GetIssue(ctx, id)
}
