package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
)

type assetParentReader struct {
	workspaces workspace.AssetParents
	projects   project.AssetParents
	issues     issue.AssetParents
}
type assetParentFact struct {
	id uuid.UUID
	at *time.Time
	by *uuid.UUID
}

func (r assetParentReader) Deletions(ctx context.Context, parents []assetdomain.ParentKey) (map[assetdomain.ParentKey]assetdomain.DeletionStamp, error) {
	var kinds []assetdomain.ScopeKind
	byKind := map[assetdomain.ScopeKind][]uuid.UUID{}
	for _, parent := range parents {
		if byKind[parent.Kind] == nil {
			kinds = append(kinds, parent.Kind)
		}
		byKind[parent.Kind] = append(byKind[parent.Kind], parent.ID)
	}
	result := map[assetdomain.ParentKey]assetdomain.DeletionStamp{}
	for _, kind := range kinds {
		ids := sortedAssetParents(byKind[kind])
		if len(ids) > 1000 {
			return nil, errors.New("asset parent fact batch exceeds limit")
		}
		rows, err := r.read(ctx, kind, ids)
		if err != nil {
			return nil, err
		}
		pending := make(map[uuid.UUID]bool, len(ids))
		for _, id := range ids {
			pending[id] = true
		}
		for _, row := range rows {
			if !pending[row.id] {
				return nil, fmt.Errorf("unexpected or repeated asset %s parent fact", kind)
			}
			delete(pending, row.id)
			if row.at != nil {
				if row.at.IsZero() {
					return nil, errors.New("asset parent has invalid deletion time")
				}
				result[assetdomain.ParentKey{Kind: kind, ID: row.id}] = assetdomain.DeletionStamp{At: *row.at, By: row.by}
			}
		}
		if len(pending) > 0 {
			return nil, fmt.Errorf("asset %s parent facts missing %d rows", kind, len(pending))
		}
	}
	return result, nil
}
func (r assetParentReader) read(ctx context.Context, kind assetdomain.ScopeKind, ids []uuid.UUID) ([]assetParentFact, error) {
	out := make([]assetParentFact, 0, len(ids))
	switch kind {
	case assetdomain.ScopeWorkspace:
		rows, err := r.workspaces.AssetWorkspaceFacts(ctx, ids)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			out = append(out, assetParentFact{row.ID, row.DeletedAt, row.DeletedByID})
		}
	case assetdomain.ScopeProject:
		rows, err := r.projects.AssetProjectFacts(ctx, ids)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			out = append(out, assetParentFact{row.ID, row.DeletedAt, row.DeletedByID})
		}
	case assetdomain.ScopeIssue:
		rows, err := r.issues.AssetIssueFacts(ctx, ids)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			out = append(out, assetParentFact{row.ID, row.DeletedAt, row.DeletedByID})
		}
	case assetdomain.ScopeComment:
		rows, err := r.issues.AssetCommentFacts(ctx, ids)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			out = append(out, assetParentFact{row.ID, row.DeletedAt, row.DeletedByID})
		}
	case assetdomain.ScopeDraft:
		rows, err := r.issues.AssetDraftFacts(ctx, ids)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			out = append(out, assetParentFact{row.ID, row.DeletedAt, row.DeletedByID})
		}
	default:
		return nil, errors.New("invalid asset parent fact kind")
	}
	return out, nil
}
