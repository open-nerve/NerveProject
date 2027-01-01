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

// LatestDescriptionVersion reads the latest live saved snapshot, using its id to break ties.
func (s *Store) LatestDescriptionVersion(ctx context.Context, id uuid.UUID) (domain.DescriptionVersion, bool, error) {
	r, err := s.queries(ctx).LatestDescriptionVersion(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.DescriptionVersion{}, false, nil
	}
	if err != nil {
		return domain.DescriptionVersion{}, false, fmt.Errorf("read the latest description version of work item %s: %w", id, err)
	}
	return descriptionVersion(r), true, nil
}

func descriptionVersion(r gen.IssueDescriptionVersion) domain.DescriptionVersion {
	v := domain.DescriptionVersion{ID: r.ID, WorkspaceID: r.WorkspaceID, ProjectID: r.ProjectID, IssueID: r.IssueID, OwnedByID: r.OwnedByID,
		HTML: r.DescriptionHtml, LastSavedAt: r.LastSavedAt, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}
	if r.DescriptionStripped != nil {
		v.Text = *r.DescriptionStripped
	}
	if r.CreatedByID != nil {
		v.CreatedByID = *r.CreatedByID
	}
	if r.UpdatedByID != nil {
		v.UpdatedByID = *r.UpdatedByID
	}
	return v
}

// GetDescriptionVersion reads a live version without locking its row.
func (s *Store) GetDescriptionVersion(ctx context.Context, id uuid.UUID) (domain.DescriptionVersion, bool, error) {
	r, err := s.queries(ctx).GetDescriptionVersion(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.DescriptionVersion{}, false, nil
	}
	if err != nil {
		return domain.DescriptionVersion{}, false, fmt.Errorf("read description version %s: %w", id, err)
	}
	return descriptionVersion(r), true, nil
}

// DescriptionVersions reads a descending keyset page in the caller's snapshot.
func (s *Store) DescriptionVersions(ctx context.Context, id uuid.UUID, after *domain.RowCursor, limit int) ([]domain.DescriptionVersion, error) {
	p := gen.DescriptionVersionsParams{IssueID: id, PageLimit: int32(limit)}
	if after != nil {
		p.HasAfter = true
		p.AfterAt = after.At
		p.AfterID = after.ID
	}
	rows, err := s.queries(ctx).DescriptionVersions(ctx, p)
	if err != nil {
		return nil, fmt.Errorf("list the description versions of work item %s: %w", id, err)
	}
	result := make([]domain.DescriptionVersion, len(rows))
	for n, r := range rows {
		result[n] = descriptionVersion(r)
	}
	return result, nil
}

// InsertDescriptionVersion records a new version attributed to this writer.
func (s *Store) InsertDescriptionVersion(ctx context.Context, v domain.DescriptionVersion) error {
	p := gen.InsertDescriptionVersionParams{ID: v.ID, WorkspaceID: v.WorkspaceID, ProjectID: v.ProjectID, IssueID: v.IssueID, Html: v.HTML, Text: v.Text,
		LastSavedAt: v.LastSavedAt, OwnedByID: v.OwnedByID, CreatedByID: v.CreatedByID, UpdatedByID: v.UpdatedByID, CreatedAt: v.CreatedAt,
		UpdatedAt: v.UpdatedAt}
	if err := s.queries(ctx).InsertDescriptionVersion(ctx, p); err != nil {
		return fmt.Errorf("insert a description version of work item %s: %w", v.IssueID, err)
	}
	app.ObserveVersion(ctx)
	return nil
}

// UpdateDescriptionVersion advances a snapshot without changing its owner or origin.
func (s *Store) UpdateDescriptionVersion(ctx context.Context, v domain.DescriptionVersion) error {
	p := gen.UpdateDescriptionVersionParams{ID: v.ID, Html: v.HTML, Text: v.Text, LastSavedAt: v.LastSavedAt, UpdatedAt: v.UpdatedAt, UpdatedByID: v.UpdatedByID}
	if err := s.queries(ctx).UpdateDescriptionVersion(ctx, p); err != nil {
		return fmt.Errorf("update description version %s: %w", v.ID, err)
	}
	app.ObserveVersion(ctx)
	return nil
}
