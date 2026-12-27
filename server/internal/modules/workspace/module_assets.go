package workspace

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The values of AssetAccess and AssetParents, which bootstrap converts to and
// from the asset module's.
type (
	AssetRequest = app.AssetRequest
	AssetHost    = app.AssetHost
	AssetParent  = app.AssetParent
	AssetIntent  = app.AssetIntent
)

const (
	AssetRead    = app.AssetRead
	AssetPrepare = app.AssetPrepare
	AssetRemove  = app.AssetRemove
)

// AssetAccess decides what a caller may do with the assets the module hosts:
// Inspect without a lock, Check under the parents' locks, which the caller
// holds before it calls it.
type AssetAccess interface {
	Inspect(context.Context, shared.Actor, AssetRequest) (AssetHost, error)
	Check(context.Context, shared.Actor, AssetRequest, AssetHost) error
}

// AssetAccess is the module's decision for the asset module.
func (m *Module) AssetAccess() AssetAccess { return m.assets }

// AssetParents uses the caller's transaction; fact reads take no row locks.
type AssetParents interface {
	ShareAssetWorkspaces(context.Context, []uuid.UUID) ([]uuid.UUID, error)
	AssetWorkspaceFacts(context.Context, []uuid.UUID) ([]AssetParent, error)
}

// AssetHostNotFound reports whether err is the 404 of the host, and
// AssetHostChanged whether it is Check's of a host that moved: bootstrap turns
// each into the asset module's.
func AssetHostNotFound(err error) bool { return errors.Is(err, domain.ErrNotFound) }
func AssetHostChanged(err error) bool  { return errors.Is(err, app.ErrAssetScopeChanged) }
