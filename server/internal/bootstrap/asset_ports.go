package bootstrap

import (
	"context"
	"maps"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
)

type assetWorkspaceLocks struct{ parents workspace.AssetParents }

func (l assetWorkspaceLocks) ShareMany(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	return l.parents.ShareAssetWorkspaces(ctx, ids)
}

type assetDraftLocks struct{ parents issue.AssetParents }

func (l assetDraftLocks) LockMany(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	return l.parents.LockAssetDrafts(ctx, ids)
}

// projectLocker is the one thing the asset module asks of project's Projects:
// the lock of its hosts' projects.
type projectLocker interface {
	LockProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error)
}

type assetProjectLocks struct{ projects projectLocker }

func (l assetProjectLocks) LockMany(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	locked, err := l.projects.LockProjects(ctx, ids)
	if err != nil {
		return nil, err
	}
	return sortedAssetParents(slices.Collect(maps.Keys(locked))), nil
}

func sortedAssetParents(ids []uuid.UUID) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if id != uuid.Nil() {
			out = append(out, id)
		}
	}
	slices.SortFunc(out, func(a, b uuid.UUID) int { return a.Compare(b) })
	return slices.Compact(out)
}
