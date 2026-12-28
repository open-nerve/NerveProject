package asset

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// AccessDeps are the owners' decisions and locks the use cases go through;
// New gives them the module's own rows.
type AccessDeps = app.AccessDeps

// The values of the owners' decisions, which bootstrap converts to and from
// each owner's: what the caller is about to do, on which host, and where the
// host stands.
type (
	AccessIntent = app.AccessIntent
	HostRequest  = app.HostRequest
	Host         = app.Host
	ScopeKind    = domain.ScopeKind
)

const (
	ReadAsset    = app.ReadAsset
	PrepareAsset = app.PrepareAsset
	RemoveAsset  = app.RemoveAsset
)

const (
	ScopeUser       = domain.ScopeUser
	ScopeWorkspace  = domain.ScopeWorkspace
	ScopeProject    = domain.ScopeProject
	ScopeNewProject = domain.ScopeNewProject
	ScopeIssue      = domain.ScopeIssue
	ScopeComment    = domain.ScopeComment
	ScopeNewComment = domain.ScopeNewComment
	ScopeDraft      = domain.ScopeDraft
)

// What bootstrap answers for a host that its owner does not show the caller,
// for one that has moved since Inspect, and for a request that is no owner's.
var (
	ErrAssetNotFound     = domain.ErrAssetNotFound
	ErrAssetScopeChanged = domain.ErrAssetScopeChanged
	ErrInvalidAsset      = domain.ErrInvalidAsset
)

// The values of Deps.Parents: a parent of files, and who deleted it when.
type (
	ParentKey     = domain.ParentKey
	DeletionStamp = domain.DeletionStamp
)
