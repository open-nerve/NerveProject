package postgresadapter

import (
	"context"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// MentionIDs reads the live mention set in account order.
func (s *Store) MentionIDs(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	ids, err := s.queries(ctx).MentionIDs(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("read whom work item %s mentions: %w", id, err)
	}
	return ids, nil
}

// InsertMentions inserts new live links in target order.
func (s *Store) InsertMentions(ctx context.Context, r app.LinkRows) error {
	p := gen.InsertMentionsParams{Ids: r.IDs, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, MentionIds: r.Targets, By: &r.By, At: r.At}
	if err := s.queries(ctx).InsertMentions(ctx, p); err != nil {
		return fmt.Errorf("insert %d mentions of work item %s: %w", len(r.IDs), r.IssueID, err)
	}
	return nil
}

// RemoveMentions soft deletes only removed live links.
func (s *Store) RemoveMentions(ctx context.Context, r app.UnlinkRows) error {
	if err := s.queries(ctx).RemoveMentions(ctx, gen.RemoveMentionsParams{IssueID: r.IssueID, MentionIds: r.Targets, By: r.By, At: r.At}); err != nil {
		return fmt.Errorf("remove %d mentions of work item %s: %w", len(r.Targets), r.IssueID, err)
	}
	return nil
}
