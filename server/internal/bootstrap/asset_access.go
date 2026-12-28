package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type assetHostAccess struct {
	workspaces workspace.AssetAccess
	projects   project.AssetAccess
	issues     issue.AssetAccess
}

func (a assetHostAccess) Inspect(ctx context.Context, actor shared.Actor, q asset.HostRequest) (asset.Host, error) {
	wi, pi, ii, err := assetOwnerIntents(q.Intent)
	if err != nil {
		return asset.Host{}, err
	}
	h := asset.Host{Scope: q.Scope}
	switch q.Scope.Kind {
	case asset.ScopeUser:
		return assetUserHost(actor, q)
	case asset.ScopeWorkspace:
		got, e := a.workspaces.Inspect(ctx, actor, workspace.AssetRequest{ID: q.Scope.ID, Intent: wi})
		err = e
		h.WorkspaceID = got.WorkspaceID
	case asset.ScopeProject, asset.ScopeNewProject:
		got, e := a.projects.Inspect(ctx, actor, project.AssetRequest{ID: q.Scope.ID, NewProject: q.Scope.Kind == asset.ScopeNewProject, Intent: pi})
		err = e
		h.WorkspaceID, h.ProjectID = got.WorkspaceID, got.ProjectID
	case asset.ScopeIssue, asset.ScopeComment, asset.ScopeNewComment, asset.ScopeDraft:
		got, e := a.issues.Inspect(ctx, actor, issue.AssetRequest{ID: q.Scope.ID, Kind: assetIssueKind(q.Scope.Kind), Intent: ii})
		err = e
		h.WorkspaceID, h.ProjectID, h.IssueID, h.CommentID, h.DraftID = got.WorkspaceID, got.ProjectID, got.IssueID, got.CommentID, got.DraftID
	default:
		return asset.Host{}, asset.ErrInvalidAsset
	}
	if err != nil {
		return asset.Host{}, assetHostError(err)
	}
	return h, nil
}

func (a assetHostAccess) Check(ctx context.Context, actor shared.Actor, q asset.HostRequest, h asset.Host) error {
	wi, pi, ii, err := assetOwnerIntents(q.Intent)
	if err != nil {
		return err
	}
	if h.Scope != q.Scope {
		return asset.ErrAssetScopeChanged
	}
	switch q.Scope.Kind {
	case asset.ScopeUser:
		now, e := assetUserHost(actor, q)
		if e != nil {
			return e
		}
		if h != now {
			return asset.ErrAssetScopeChanged
		}
		return nil
	case asset.ScopeWorkspace:
		err = a.workspaces.Check(ctx, actor, workspace.AssetRequest{ID: q.Scope.ID, Intent: wi}, workspace.AssetHost{WorkspaceID: h.WorkspaceID})
	case asset.ScopeProject, asset.ScopeNewProject:
		err = a.projects.Check(ctx, actor,
			project.AssetRequest{ID: q.Scope.ID, NewProject: q.Scope.Kind == asset.ScopeNewProject, Intent: pi},
			project.AssetHost{WorkspaceID: h.WorkspaceID, ProjectID: h.ProjectID})
	case asset.ScopeIssue, asset.ScopeComment, asset.ScopeNewComment, asset.ScopeDraft:
		err = a.issues.Check(ctx, actor,
			issue.AssetRequest{ID: q.Scope.ID, Kind: assetIssueKind(q.Scope.Kind), Intent: ii},
			issue.AssetHost{WorkspaceID: h.WorkspaceID, ProjectID: h.ProjectID, IssueID: h.IssueID, CommentID: h.CommentID, DraftID: h.DraftID})
	default:
		return asset.ErrInvalidAsset
	}
	return assetHostError(err)
}

func assetOwnerIntents(intent asset.AccessIntent) (workspace.AssetIntent, project.AssetIntent, issue.AssetIntent, error) {
	switch intent {
	case asset.ReadAsset:
		return workspace.AssetRead, project.AssetRead, issue.AssetRead, nil
	case asset.PrepareAsset:
		return workspace.AssetPrepare, project.AssetPrepare, issue.AssetPrepare, nil
	case asset.RemoveAsset:
		return workspace.AssetRemove, project.AssetRemove, issue.AssetRemove, nil
	default:
		return 0, 0, 0, asset.ErrInvalidAsset
	}
}
func assetIssueKind(kind asset.ScopeKind) issue.AssetHostKind {
	switch kind {
	case asset.ScopeIssue:
		return issue.AssetIssue
	case asset.ScopeComment:
		return issue.AssetComment
	case asset.ScopeNewComment:
		return issue.AssetNewComment
	case asset.ScopeDraft:
		return issue.AssetDraft
	}
	return 0
}
func assetHostError(err error) error {
	if workspace.AssetHostNotFound(err) || project.AssetHostNotFound(err) || issue.AssetHostNotFound(err) {
		return asset.ErrAssetNotFound
	}
	if workspace.AssetHostChanged(err) || project.AssetHostChanged(err) || issue.AssetHostChanged(err) {
		return asset.ErrAssetScopeChanged
	}
	return err
}

// The authentication middleware identifies the current user; capability
// issuance also rechecks its credential, an upload's under the account's
// first row lock and a read's in its snapshot.
func assetUserHost(actor shared.Actor, q asset.HostRequest) (asset.Host, error) {
	if actor.UserID == uuid.Nil() {
		return asset.Host{}, shared.Unauthenticated()
	}
	if q.Scope.ID != uuid.Nil() {
		return asset.Host{}, asset.ErrInvalidAsset
	}
	return asset.Host{Scope: q.Scope}, nil
}
