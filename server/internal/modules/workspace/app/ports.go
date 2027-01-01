// Package app holds the workspace module's use cases (M3 design 6.2) and the
// ports they need: small repository interfaces per use case, the clock, and
// the other modules' adapters as bootstrap converts them.
package app

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ErrNotFound is a repository's answer for a row that is not there.
var ErrNotFound = errors.New("workspace: not found")

// Clock gives the time the use cases write into the audit columns (M2
// design 3.13).
type Clock interface {
	Now() time.Time
}

// AccountState is an account's state as Accounts reads it under its lock:
// identity's value, converted in bootstrap/workspace_ports.go (M3 design 6.5).
type AccountState struct {
	ID     uuid.UUID
	Email  string
	Active bool
}

// Accounts locks an account row FOR SHARE and returns the account's state;
// found is false when there is no such account (M3 design 6.5). identity
// implements it (identity.Provide). Call it before the transaction locks any
// other row (M3 design 3.6 conventions 1 and 6); the transaction takes no
// stronger lock of this row afterwards: the lock keeps the account from being
// deactivated until the transaction ends, and the state is the one committed
// before it. An address is matched as given.
type Accounts interface {
	ShareAccount(ctx context.Context, id uuid.UUID) (state AccountState, found bool, err error)
	ShareAccountByEmail(ctx context.Context, email string) (state AccountState, found bool, err error)
}

// WorkspaceRow is a workspace to insert: checked values, its id, its
// creator and the time of the use case's clock.
type WorkspaceRow struct {
	ID               uuid.UUID
	Name             string
	Slug             string
	OrganizationSize *string
	Timezone         string
	CreatedBy        uuid.UUID
	Now              time.Time
}

// MemberRow is a workspace membership to insert, active.
type MemberRow struct {
	ID          uuid.UUID
	WorkspaceID uuid.UUID
	MemberID    uuid.UUID
	Role        shared.Role
	CreatedBy   uuid.UUID
	Now         time.Time
}

// PublicProfile is an account's public profile as MemberProfiles reads it:
// identity's value, converted in bootstrap/workspace_ports.go (M3 design 6.5).
type PublicProfile struct {
	AvatarAssetID *uuid.UUID
	ID            uuid.UUID
	Email         string
	FirstName     string
	LastName      string
	DisplayName   string
}

// MemberProfiles reads the public profile of each account of ids that
// exists, deactivated ones too, without a lock (M3 design 6.5): the way a
// use case reads another account, also inside a transaction that holds a
// workspace's lock (M3 design 3.6 convention 1). identity implements it
// (identity.Provide).
type MemberProfiles interface {
	PublicProfiles(ctx context.Context, ids []uuid.UUID) ([]PublicProfile, error)
}

// WorkspaceCreator inserts a workspace and its first member.
type WorkspaceCreator interface {
	PermissionProtector
	// CreateWorkspace inserts w and returns it as stored, without a role and
	// with no member counted; domain.ErrSlugTaken when an undeleted
	// workspace has its slug.
	CreateWorkspace(ctx context.Context, w WorkspaceRow) (domain.Workspace, error)
	// CreateMember inserts m.
	CreateMember(ctx context.Context, m MemberRow) error
}

// WorkspaceLister lists a user's workspaces.
type WorkspaceLister interface {
	// ListWorkspaces returns the undeleted workspaces of which userID is an
	// active member, with his role and the number of active members, by
	// name, then id (M3 design 3.12).
	ListWorkspaces(ctx context.Context, userID uuid.UUID) ([]domain.Workspace, error)
}

// WorkspaceFinder reads a workspace by its slug.
type WorkspaceFinder interface {
	// WorkspaceBySlug returns the undeleted workspace with slug and its
	// number of active members, without a role; ErrNotFound when there is
	// none.
	WorkspaceBySlug(ctx context.Context, slug string) (domain.Workspace, error)
}

// MemberLister reads a workspace and lists its memberships.
type MemberLister interface {
	WorkspaceFinder
	// ListMembers returns the undeleted memberships of the workspace, active
	// or not, by created_at, then id (M3 design 3.12).
	ListMembers(ctx context.Context, workspaceID uuid.UUID) ([]domain.Membership, error)
}

// MemberLocker reads a membership and locks its workspace: the first steps
// of a write on a membership named by its id (M3 design 3.6: read the row,
// lock the workspace, read the row again).
type MemberLocker interface {
	// MemberByID returns the undeleted membership id, active or not;
	// ErrNotFound when there is none.
	MemberByID(ctx context.Context, id uuid.UUID) (domain.Membership, error)
	// LockWorkspace locks the undeleted workspace id FOR NO KEY UPDATE until
	// the transaction ends; ErrNotFound when there is none, also when it was
	// deleted while the lock waited.
	LockWorkspace(ctx context.Context, id uuid.UUID) error
}

// MemberUpdater changes a membership's role under its workspace's lock.
type MemberUpdater interface {
	PermissionProtector
	MemberLocker
	// UpdateMemberRole sets the membership's role, by the account by at now,
	// and returns it as stored.
	UpdateMemberRole(ctx context.Context, id uuid.UUID, role shared.Role, by uuid.UUID, now time.Time) (domain.Membership, error)
}

// MembershipEnder ends a membership of a workspace under the workspace's
// FOR NO KEY UPDATE (M3 design 3.6, 3.8), in the transaction ctx carries.
type MembershipEnder interface {
	PermissionProtector
	// DeletePendingInvitations soft-deletes the workspace's pending
	// invitation to email, if there is one, by the account by at now; a
	// declined one stays.
	DeletePendingInvitations(ctx context.Context, workspaceID uuid.UUID, email string, by uuid.UUID, now time.Time) error
	// EndMember ends userID's active, undeleted membership of the
	// workspace, by the account by at now; the row stays.
	EndMember(ctx context.Context, workspaceID, userID, by uuid.UUID, now time.Time) error
}

// WorkspaceLeaver ends the caller's own membership of a workspace named by
// its slug, under the workspace's lock.
type WorkspaceLeaver interface {
	WorkspaceLocker
	MembershipEnder
	// HasOtherAdmin reports whether the workspace has an active admin other
	// than userID.
	HasOtherAdmin(ctx context.Context, workspaceID, userID uuid.UUID) (bool, error)
}

// MemberRemover removes a membership named by its id under its workspace's
// lock.
type MemberRemover interface {
	MemberLocker
	MembershipEnder
}

// WorkspaceLocker and WorkspaceSharer are the parent locks of the writes on
// a workspace named by its slug (M3 design 3.6 convention 2), in the
// transaction ctx carries: each locks the undeleted workspace with slug
// until the transaction ends and returns its id; ErrNotFound when there is
// none, also when it was deleted while the lock waited.
//
// WorkspaceLocker locks FOR NO KEY UPDATE: for a write of the workspace row
// itself or of a membership.
type WorkspaceLocker interface {
	LockWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, error)
}

// WorkspaceSharer locks FOR SHARE: for a write that adds or changes a row
// under the workspace.
type WorkspaceSharer interface {
	ShareWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, error)
}

// WorkspaceUpdater changes a workspace row under its lock.
type WorkspaceUpdater interface {
	WorkspaceLocker
	// UpdateWorkspace applies p to the workspace id, by the account by at
	// now, and returns it as stored with its number of active members,
	// without a role.
	UpdateWorkspace(ctx context.Context, id uuid.UUID, p domain.WorkspacePatch, by uuid.UUID, now time.Time) (domain.Workspace, error)
}

// WorkspaceDeleter soft-deletes a workspace and the rows under it, under its
// lock. Each step sets deleted_at and updated_at to now and updated_by_id to
// by, on the undeleted rows only.
type WorkspaceDeleter interface {
	PermissionProtector
	PermissionUsersForWorkspace(context.Context, uuid.UUID) ([]uuid.UUID, error)
	WorkspaceLocker
	// LockWorkspaceInvitations locks the workspace's undeleted invitations,
	// pending or declined, FOR NO KEY UPDATE in id order, until the
	// transaction ends, and returns their ids in that order (M3 design 3.6
	// convention 5's exception).
	LockWorkspaceInvitations(ctx context.Context, workspaceID uuid.UUID) ([]uuid.UUID, error)
	// DeleteWorkspace soft-deletes the workspace row.
	DeleteWorkspace(ctx context.Context, id, by uuid.UUID, now time.Time) error
	// DeleteInvitations soft-deletes the undeleted invitations of ids, and
	// no other: those LockWorkspaceInvitations returned.
	DeleteInvitations(ctx context.Context, ids []uuid.UUID, by uuid.UUID, now time.Time) error
	// DeleteWorkspaceMembers soft-deletes its memberships, active or not.
	DeleteWorkspaceMembers(ctx context.Context, workspaceID, by uuid.UUID, now time.Time) error
	// DeleteWorkspacePreferences soft-deletes its members' display
	// settings.
	DeleteWorkspacePreferences(ctx context.Context, workspaceID, by uuid.UUID, now time.Time) error
}

// AllMembershipsEnder ends every workspace membership of a deactivated
// account and deletes every invitation to its address, and the pending
// ones of a workspace it leaves with no active member (M3 design 3.6
// convention 6, 3.7, 3.9): the Deactivator's repository. It runs in the
// transaction ctx carries, which identity's deactivation began and holds
// the account row's FOR NO KEY UPDATE in.
type AllMembershipsEnder interface {
	PermissionProtector
	// LockMemberWorkspaces locks the undeleted workspaces of which userID is
	// an active member FOR NO KEY UPDATE in id order, until the transaction
	// ends, and returns their ids in that order. One deleted while the lock
	// waited is left out.
	LockMemberWorkspaces(ctx context.Context, userID uuid.UUID) ([]uuid.UUID, error)
	// SoleAdmin reports whether userID is the only active admin of one of
	// the workspaces that has another active member (M3 design 3.7 rule 2).
	SoleAdmin(ctx context.Context, workspaceIDs []uuid.UUID, userID uuid.UUID) (bool, error)
	// LockInvitationsToDelete locks FOR NO KEY UPDATE in id order, until
	// the transaction ends, the invitations a deactivation deletes, and
	// returns their ids in that order: the undeleted invitations to email,
	// pending or declined, of every workspace (M3 design 3.8), and the
	// pending ones of each of the workspaces where userID has no other
	// active member (3.7), so call it before his memberships end. The
	// invitations to his address lie mostly in workspaces he does not lock,
	// where another deactivation may hold them; every deactivation takes the
	// invitation rows it finds here in id order, and writes no other, so
	// that two do not wait for each other in a cycle over them (3.6's global
	// order, 3.9).
	LockInvitationsToDelete(ctx context.Context, workspaceIDs []uuid.UUID, userID uuid.UUID, email string) ([]uuid.UUID, error)
	// DeleteInvitations soft-deletes the undeleted invitations of ids, by
	// the account by at now, and no other: those LockInvitationsToDelete
	// returned.
	DeleteInvitations(ctx context.Context, ids []uuid.UUID, by uuid.UUID, now time.Time) error
	// EndWorkspaceMemberships ends userID's active, undeleted memberships
	// of the workspaces, by the account by at now; the rows stay.
	EndWorkspaceMemberships(ctx context.Context, workspaceIDs []uuid.UUID, userID, by uuid.UUID, now time.Time) error
}

// ProjectCascade is what the workspace's writes ask of the projects (M3
// design 3.3): the project module implements it (project.New's Cascade).
// Each method runs in the transaction ctx carries, writes by and now into
// the rows it changes, and returns a failure as itself, so the caller's
// whole write rolls back.
type ProjectCascade interface {
	// LockWorkspaceProjects locks the workspace's undeleted projects,
	// archived ones too, FOR NO KEY UPDATE in id order, until the
	// transaction ends, and returns their ids in that order: the deletion's
	// lock of its projects, after the lock of its invitations and before it
	// reads its moment (M4 design 3.5).
	LockWorkspaceProjects(ctx context.Context, workspaceID uuid.UUID) ([]uuid.UUID, error)
	// DeleteWorkspaceProjects soft-deletes the workspace's M3 project rows.
	DeleteWorkspaceProjects(ctx context.Context, workspaceID uuid.UUID, by uuid.UUID, now time.Time) error
	// DemoteToGuest makes userID a guest in each of the workspace's projects
	// he has a membership of, ended ones too, at the moment and by the
	// account of the change that made him the workspace's guest: an admin's
	// change of his role (updateWorkspaceMember), or his own acceptance of
	// an invitation as a guest that restores his ended membership
	// (acceptWorkspaceInvitation).
	DemoteToGuest(ctx context.Context, workspaceID, userID, by uuid.UUID, now time.Time) error
	// EndMemberships ends userID's active memberships of the workspaces'
	// projects, which it finds when it is called, at the moment and by the
	// account of the ending of his membership of those workspaces: an
	// admin's removal of him (removeWorkspaceMember), his own leaving
	// (leaveWorkspace), or his account's deactivation (Deactivator), which
	// calls it once across every workspace of his. It refuses with
	// project.sole_admin, and ends none, when he is the only active admin
	// of one of them that has other active members (M3 design 3.7 rule 2).
	EndMemberships(ctx context.Context, workspaceIDs []uuid.UUID, userID, by uuid.UUID, now time.Time) error
}

// ProjectMembershipCounts counts an account's memberships of a workspace's
// projects (M3 design 6.5): the project module implements it
// (project.Provide).
type ProjectMembershipCounts interface {
	// CountInactive is the number of userID's ended, undeleted memberships
	// of the workspace's projects, read without a lock.
	CountInactive(ctx context.Context, workspaceID, userID uuid.UUID) (int, error)
}

// MemberReactivator restores an account's ended membership of a workspace
// named by its slug, under the workspace's lock (M3 design 3.11).
type MemberReactivator interface {
	PermissionProtector
	WorkspaceLocker
	// MemberOf returns userID's undeleted membership of the workspace,
	// active or ended; found is false when there is none.
	MemberOf(ctx context.Context, workspaceID, userID uuid.UUID) (m domain.Membership, found bool, err error)
	// ReactivateMember makes userID's ended, undeleted membership of the
	// workspace active again, its role kept, at now.
	ReactivateMember(ctx context.Context, workspaceID, userID uuid.UUID, now time.Time) error
}

// PreferencesRow is a change of an account's display settings in a
// workspace, and the id of the row if the change inserts one.
type PreferencesRow struct {
	ID          uuid.UUID
	WorkspaceID uuid.UUID
	UserID      uuid.UUID
	Patch       domain.PreferencesPatch
	Now         time.Time
}

// PreferencesReader reads an account's display settings in a workspace.
type PreferencesReader interface {
	WorkspaceFinder
	// Preferences returns userID's settings in workspaceID; found is false
	// while there is no undeleted row.
	Preferences(ctx context.Context, workspaceID, userID uuid.UUID) (p domain.Preferences, found bool, err error)
}

// PreferencesWriter writes an account's display settings in a workspace
// under the workspace's lock.
type PreferencesWriter interface {
	WorkspaceSharer
	// UpsertPreferences applies r.Patch to the account's undeleted row, or
	// inserts one with domain.DefaultPreferences and the patch applied, and
	// returns the settings as stored.
	UpsertPreferences(ctx context.Context, r PreferencesRow) (domain.Preferences, error)
}

// SlugChecker tells whether a slug is taken.
type SlugChecker interface {
	// SlugTaken reports whether an undeleted workspace has slug.
	SlugTaken(ctx context.Context, slug string) (bool, error)
}
