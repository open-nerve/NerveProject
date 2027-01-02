package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// ScopeEffect freezes the actual host and placement, including preparations
// that have no bytes yet. Neither content nor object keys cross this port.
type ScopeEffect struct {
	ID, Project, Issue, Comment, Draft uuid.UUID
	Revision                           int64
	Bound, Uploaded                    bool
}
type ScopeRows interface {
	ScopeReader
	AssetLocker
}

// ScopeEffects uses the cleanup worker's exact selector. In write mode the
// caller first locks the host against new placements. Lock rows in the same
// ascending order as DeleteScope and use their post-wait values.
func ScopeEffects(ctx context.Context, rows ScopeRows, workspace, project uuid.UUID, lock bool) ([]ScopeEffect, error) {
	if workspace == uuid.Nil() {
		return nil, domain.ErrInvalidAsset
	}
	kind, id := domain.ScopeWorkspace, workspace
	if project != uuid.Nil() {
		kind, id = domain.ScopeProject, project
	}
	var out []ScopeEffect
	var after uuid.UUID
	for {
		page, err := rows.ListScope(ctx, kind, id, after, 256)
		if err != nil {
			return nil, err
		}
		if len(page) == 0 {
			return out, nil
		}
		ids := make([]uuid.UUID, len(page))
		for i, a := range page {
			if a.ID.Compare(after) <= 0 {
				return nil, domain.ErrInvalidAsset
			}
			after = a.ID
			ids[i] = a.ID
		}
		if lock {
			page, err = rows.LockAssets(ctx, ids)
			if err != nil {
				return nil, err
			}
			if len(page) != len(ids) {
				return nil, domain.ErrInvalidAsset
			}
		}
		for i, a := range page {
			p := a.Placement
			if a.ID != ids[i] || p.WorkspaceID != workspace || project != uuid.Nil() && p.ProjectID != project {
				return nil, domain.ErrInvalidAsset
			}
			if a.DeletedAt != nil {
				continue
			}
			out = append(out, ScopeEffect{ID: a.ID, Project: p.ProjectID, Issue: p.IssueID, Comment: p.CommentID, Draft: p.DraftID,
				Revision: a.StorageRevision, Bound: a.BoundAt != nil, Uploaded: a.Uploaded})
		}
	}
}
