package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AssetIntent is what the asset module is about to do with an asset of the
// host: read it, prepare an upload for it, or remove it.
type AssetIntent uint8

const (
	AssetRead AssetIntent = iota + 1
	AssetPrepare
	AssetRemove
)

// AssetRequest names the host of an asset, and the intent: the project ID,
// or, for the cover of a project about to be created, the workspace ID.
type AssetRequest struct {
	ID         uuid.UUID
	NewProject bool
	Intent     AssetIntent
}

// AssetHost is where the host stands, as Inspect found it: ProjectID is nil
// for a project about to be created.
type AssetHost struct{ WorkspaceID, ProjectID uuid.UUID }

// ErrAssetScopeChanged is Check's when the host is no longer where Inspect
// found it: an error of the module's own, which bootstrap turns into the
// asset module's.
var ErrAssetScopeChanged = errors.New("project asset host scope changed")

// AssetAccess decides, for the asset module, what a caller may do with a
// project's assets: reading asks for project.read, the rest for
// project.update, or project.create in the workspace for one about to be
// created.
type AssetAccess struct {
	projects ProjectReader
	auth     shared.Authorizer
}

// NewAssetAccess returns the decision over the project store and the
// Authorizer.
func NewAssetAccess(projects ProjectReader, auth shared.Authorizer) *AssetAccess {
	return &AssetAccess{projects: projects, auth: auth}
}

// Inspect decides without a lock, before the asset module takes its own, and
// answers the host, whose rows are then locked.
func (a *AssetAccess) Inspect(ctx context.Context, actor shared.Actor, q AssetRequest) (AssetHost, error) {
	h, _, err := a.read(ctx, actor, q)
	return h, err
}

// Check decides again under those locks, holds the host to be the one Inspect
// answered, before, and refuses a write on an archived project.
func (a *AssetAccess) Check(ctx context.Context, actor shared.Actor, q AssetRequest, before AssetHost) error {
	h, archived, err := a.read(ctx, actor, q)
	if err != nil {
		return err
	}
	if h != before {
		return ErrAssetScopeChanged
	}
	if q.Intent != AssetRead && archived {
		return domain.ErrArchived
	}
	return nil
}

func (a *AssetAccess) read(ctx context.Context, actor shared.Actor, q AssetRequest) (AssetHost, bool, error) {
	if q.ID == uuid.Nil() || q.Intent < AssetRead || q.Intent > AssetRemove {
		return AssetHost{}, false, errors.New("invalid project asset request")
	}
	if q.NewProject {
		if _, err := decide(ctx, a.auth, actor, domain.ActionCreate, q.ID, uuid.Nil(), domain.ErrWorkspaceNotFound); err != nil {
			return AssetHost{}, false, err
		}
		return AssetHost{WorkspaceID: q.ID}, false, nil
	}
	p, found, err := a.projects.GetProject(ctx, q.ID, actor.UserID)
	if err != nil {
		return AssetHost{}, false, err
	}
	if !found {
		return AssetHost{}, false, domain.ErrNotFound
	}
	action := domain.ActionUpdate
	if q.Intent == AssetRead {
		action = domain.ActionRead
	}
	if _, err := decide(ctx, a.auth, actor, action, p.WorkspaceID, p.ID, domain.ErrNotFound); err != nil {
		return AssetHost{}, false, err
	}
	return AssetHost{WorkspaceID: p.WorkspaceID, ProjectID: p.ID}, p.ArchivedAt != nil, nil
}
