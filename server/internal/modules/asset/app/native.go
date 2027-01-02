package app

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// FileEffect contains only identity and revision. The deleting operation
// covers any matching file row, even before binding and publication.
type FileEffect struct {
	ID, Issue, Comment uuid.UUID
	Revision           int64
	Bound              bool
}
type FileScope struct {
	Workspace, Project, Actor, Issue, Comment uuid.UUID
	Issues, Images, Attachments               []uuid.UUID
	Lock                                      bool
	At                                        time.Time
}
type FileRows interface {
	DeletionEffects(context.Context, FileScope) ([]FileEffect, error)
	FindAssets(context.Context, []uuid.UUID) ([]domain.Asset, error)
	AssetLocker
}

func FileEffects(ctx context.Context, store FileRows, q FileScope) ([]FileEffect, error) {
	if len(q.Images) == 0 && len(q.Attachments) == 0 {
		return store.DeletionEffects(ctx, q)
	}
	ids := slices.Compact(slices.SortedFunc(slices.Values(slices.Concat(q.Images, q.Attachments)), uuid.UUID.Compare))
	read := store.FindAssets
	if q.Lock {
		read = store.LockAssets
	}
	rows, err := read(ctx, ids)
	if err != nil {
		return nil, err
	}
	if len(rows) != len(ids) {
		return nil, domain.ErrAssetNotFound
	}
	request := ContentBindRequest{ActorID: q.Actor, Host: ContentHost{WorkspaceID: q.Workspace, ProjectID: q.Project, IssueID: q.Issue},
		ImageIDs: q.Images, AttachmentIDs: q.Attachments, NewComment: len(q.Attachments) > 0}
	if err := checkContentRows(request, rows); err != nil {
		return nil, err
	}
	var result []FileEffect
	for _, row := range rows {
		// P4 may preserve existing images, never publish a private preparation.
		if !request.NewComment && row.BoundAt == nil {
			return nil, domain.ErrAssetNotFound
		}
		result = append(result, FileEffect{ID: row.ID, Issue: q.Issue, Revision: row.StorageRevision, Bound: row.BoundAt != nil})
	}
	return result, nil
}
