package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
)

// NotificationState reads, alone and without a lock, the name and the group
// of the project's undeleted state stateID, its triage state too: what
// project.Provide offers the notification module's snapshot (M7 P1b spec
// 2.5, 2.6); found is false when there is none. It reads in the
// transaction ctx carries.
func (s *Store) NotificationState(ctx context.Context, projectID, stateID uuid.UUID) (app.NotificationState, bool, error) {
	r, err := s.queries(ctx).NotificationState(ctx, gen.NotificationStateParams{ID: stateID, ProjectID: projectID})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.NotificationState{}, false, nil
	case err != nil:
		return app.NotificationState{}, false, fmt.Errorf("read state %s of project %s for a notification: %w", stateID, projectID, err)
	}
	return app.NotificationState{Name: r.Name, Group: r.Group}, true, nil
}
