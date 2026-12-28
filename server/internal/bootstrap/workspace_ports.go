package bootstrap

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// workspaceIDs is workspace's WorkspaceDirectory for the modules that take a
// workspace by its id alone: the same read without a lock, and the same locks.
type workspaceIDs struct {
	directory workspace.WorkspaceDirectory
}

func (d workspaceIDs) WorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w, found, err := d.directory.WorkspaceBySlug(ctx, slug)
	return w.ID, found, err
}

func (d workspaceIDs) ShareWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w, found, err := d.directory.ShareWorkspaceBySlug(ctx, slug)
	return w.ID, found, err
}

func (d workspaceIDs) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (bool, error) {
	_, found, err := d.directory.ShareWorkspaceByID(ctx, id)
	return found, err
}

// projectWorkspaces is workspace's WorkspaceDirectory as project's port:
// the same reads and locks, each workspace converted.
type projectWorkspaces struct {
	directory workspace.WorkspaceDirectory
}

func (d projectWorkspaces) WorkspaceBySlug(ctx context.Context, slug string) (project.Workspace, bool, error) {
	w, found, err := d.directory.WorkspaceBySlug(ctx, slug)
	return project.Workspace(w), found, err
}

func (d projectWorkspaces) ShareWorkspaceBySlug(ctx context.Context, slug string) (project.Workspace, bool, error) {
	w, found, err := d.directory.ShareWorkspaceBySlug(ctx, slug)
	return project.Workspace(w), found, err
}

func (d projectWorkspaces) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (project.Workspace, bool, error) {
	w, found, err := d.directory.ShareWorkspaceByID(ctx, id)
	return project.Workspace(w), found, err
}

// workspaceAccounts is identity's Accounts as workspace's port: the same
// locks, identity's AccountState converted into workspace's.
type workspaceAccounts struct {
	accounts identity.Accounts
}

func (a workspaceAccounts) ShareAccount(ctx context.Context, id uuid.UUID) (workspace.AccountState, bool, error) {
	state, found, err := a.accounts.ShareAccount(ctx, id)
	return workspace.AccountState(state), found, err
}

func (a workspaceAccounts) ShareAccountByEmail(ctx context.Context, email string) (workspace.AccountState, bool, error) {
	state, found, err := a.accounts.ShareAccountByEmail(ctx, email)
	return workspace.AccountState(state), found, err
}

// workspaceCallerAccount is identity's CredentialLock as workspace's
// CallerAccountLock: the same lock, its answer converted.
type workspaceCallerAccount struct {
	lock identity.CredentialLock
}

func (a workspaceCallerAccount) LockCallerAccount(ctx context.Context, actor shared.Actor, now time.Time) (workspace.AccountState, error) {
	state, err := a.lock.LockCallerAccount(ctx, actor, now)
	return workspace.AccountState(state), err
}

// workspaceProfiles is identity's PublicProfiles as workspace's
// MemberProfiles: the same read, each profile converted.
type workspaceProfiles struct {
	profiles identity.PublicProfiles
}

func (p workspaceProfiles) PublicProfiles(ctx context.Context, ids []uuid.UUID) ([]workspace.PublicProfile, error) {
	profiles, err := p.profiles.PublicProfiles(ctx, ids)
	return converted(profiles, err, func(p identity.PublicProfile) workspace.PublicProfile { return workspace.PublicProfile(p) })
}
