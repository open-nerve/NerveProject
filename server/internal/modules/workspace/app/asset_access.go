package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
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

// AssetRequest names the workspace that hosts an asset, and the intent.
type AssetRequest struct {
	ID     uuid.UUID
	Intent AssetIntent
}

// AssetHost is where the host stands, as Inspect found it.
type AssetHost struct{ WorkspaceID uuid.UUID }

// ErrAssetScopeChanged is Check's when the host is no longer where Inspect
// found it: an error of the module's own, which bootstrap turns into the
// asset module's.
var ErrAssetScopeChanged = errors.New("workspace asset host scope changed")

// AssetAccess decides, for the asset module, what a caller may do with a
// workspace's assets: reading asks for workspace.read, the rest for
// workspace.update.
type AssetAccess struct{ auth shared.Authorizer }

// NewAssetAccess returns the decision over the Authorizer.
func NewAssetAccess(auth shared.Authorizer) *AssetAccess { return &AssetAccess{auth: auth} }

// Inspect decides without a lock, before the asset module takes its own, and
// answers the host, whose rows are then locked.
func (a *AssetAccess) Inspect(ctx context.Context, actor shared.Actor, q AssetRequest) (AssetHost, error) {
	if q.ID == uuid.Nil() || q.Intent < AssetRead || q.Intent > AssetRemove {
		return AssetHost{}, errors.New("invalid workspace asset request")
	}
	action := domain.ActionUpdate
	if q.Intent == AssetRead {
		action = domain.ActionRead
	}
	if _, err := decide(ctx, a.auth, actor, action, q.ID, domain.ErrNotFound); err != nil {
		return AssetHost{}, err
	}
	return AssetHost{WorkspaceID: q.ID}, nil
}

// Check decides again under those locks, and holds the host to be the one
// Inspect answered, before.
func (a *AssetAccess) Check(ctx context.Context, actor shared.Actor, q AssetRequest, before AssetHost) error {
	h, err := a.Inspect(ctx, actor, q)
	if err != nil {
		return err
	}
	if h != before {
		return ErrAssetScopeChanged
	}
	return nil
}
