package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// LatestActivity reads the latest live activity of any field under the work item.
func (s *Store) LatestActivity(ctx context.Context, issueID uuid.UUID) (app.ActivityRecord, bool, error) {
	r, err := s.queries(ctx).LatestActivity(ctx, issueID)
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ActivityRecord{}, false, nil
	}
	if err != nil {
		return app.ActivityRecord{}, false, fmt.Errorf("read the latest activity of work item %s: %w", issueID, err)
	}
	return app.ActivityRecord{ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, ActorID: r.ActorID,
		Activity: domain.Activity{Field: r.Field, Verb: domain.Verb(r.Verb), OldValue: r.OldValue, NewValue: r.NewValue,
			OldIdentifier: r.OldIdentifier, NewIdentifier: r.NewIdentifier, Comment: r.Comment}, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}, true, nil
}

// MergeDescriptionActivity moves an existing description row to a later save: its time and its audit.
func (s *Store) MergeDescriptionActivity(ctx context.Context, m app.DescriptionActivityMerge) error {
	if err := s.queries(ctx).MergeDescriptionActivity(ctx, gen.MergeDescriptionActivityParams{ID: m.ID, By: m.By, At: m.At}); err != nil {
		return fmt.Errorf("move description activity %s to a later save: %w", m.ID, err)
	}
	return nil
}
