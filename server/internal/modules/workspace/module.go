// Package workspace is the workspaces module (M3 design 3.3, 6.2):
// workspaces, their members and their invitations. It brings creating,
// listing, reading, changing, deleting and leaving workspaces, checking a
// slug, listing the members, changing their roles and removing them, each
// member's display settings, and the invitations, ends a deactivated
// account's memberships for identity, and offers the other modules its
// reads through ports.
package workspace

import (
	"context"
	"log/slog"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/purge"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/http"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WorkspaceRoles reads a caller's active role in a workspace: access's port
// (M3 design 6.5). ok is false unless the membership is active, its row not
// deleted and the workspace not deleted. It reads in the transaction ctx
// carries.
type WorkspaceRoles interface {
	ActiveRole(ctx context.Context, workspaceID, userID uuid.UUID) (role shared.Role, ok bool, err error)
}

// WorkspaceRolesMany reads many accounts' active roles in a workspace at
// once: access's port for its DecideMany (M7 P1b spec 2.7). The roles of
// those of ids whose membership is active, as ActiveRole reads one's, by
// account. It reads in the transaction ctx carries.
type WorkspaceRolesMany interface {
	ActiveRoles(ctx context.Context, workspaceID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]shared.Role, error)
}

// WorkspaceDirectory finds an undeleted workspace by its slug for the
// project and issue modules, or locks one by its id (M3 design 6.5, M4
// design 3.3); found is false when there is none.
type WorkspaceDirectory interface {
	// WorkspaceBySlug reads it without a lock.
	WorkspaceBySlug(ctx context.Context, slug string) (w DirectoryEntry, found bool, err error)
	// ShareWorkspaceBySlug locks its row FOR SHARE until the transaction
	// ctx carries ends: the parent lock of a write that adds a project
	// (M3 design 3.6 convention 2). A workspace deleted while the lock
	// waited is not found.
	ShareWorkspaceBySlug(ctx context.Context, slug string) (w DirectoryEntry, found bool, err error)
	// ShareWorkspaceByID locks the undeleted workspace id's row FOR SHARE
	// until the transaction ctx carries ends: the first lock of every write
	// on a project of it (M3 design 3.6 convention 2). A workspace deleted
	// while the lock waited is not found.
	ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (w DirectoryEntry, found bool, err error)
}

// WorkspaceLocks locks a workspace's row for another module's write that
// must run alone in the workspace: a webhook's creation, which counts the
// workspace's webhooks under the lock (M8 P2c spec R23).
type WorkspaceLocks interface {
	// LockWorkspaceBySlug locks the undeleted workspace slug names FOR NO
	// KEY UPDATE until the transaction ctx carries ends, as a change of a
	// role in it and its deletion do. found is false when there is none,
	// also when it was deleted while the lock waited.
	LockWorkspaceBySlug(ctx context.Context, slug string) (id uuid.UUID, found bool, err error)
}

// WorkspaceMembers locks the memberships that a write of the project
// module makes project members from (M3 design 3.6 convention 3).
type WorkspaceMembers interface {
	ProtectChanges(ctx context.Context, workspaceID uuid.UUID, users []uuid.UUID) error
	// ShareMembers locks userIDs' undeleted memberships of workspaceID,
	// active or not, FOR SHARE in id order until the transaction ctx
	// carries ends, and returns the roles of the active ones by account.
	ShareMembers(ctx context.Context, workspaceID uuid.UUID, userIDs []uuid.UUID) (map[uuid.UUID]shared.Role, error)
}

// WorkspaceMemberDirectory reads target memberships, including ended ones, without locks.
type WorkspaceMemberDirectory interface {
	MemberExists(context.Context, uuid.UUID, uuid.UUID) (bool, error)
}

// DirectoryEntry is the workspace WorkspaceDirectory finds: bootstrap
// converts it into project's value (M3 design 6.5).
type DirectoryEntry = app.DirectoryEntry

// Provided are the adapters workspace offers the other modules. They depend
// on the pool alone, so bootstrap builds them before any module (M3 design
// 6.6, step 2).
type Provided struct {
	ImageReferences          purge.Referrer
	AssetParents             AssetParents
	Purger                   *purge.Purger
	WorkspaceRoles           WorkspaceRoles
	WorkspaceRolesMany       WorkspaceRolesMany
	WorkspaceDirectory       WorkspaceDirectory
	WorkspaceLocks           WorkspaceLocks
	WorkspaceMembers         WorkspaceMembers
	WorkspaceMemberDirectory WorkspaceMemberDirectory
	store                    *postgresadapter.Store
}

// Provide builds workspace's adapters for the other modules.
func Provide(pool *pgxpool.Pool) Provided {
	directory := postgresadapter.NewDirectory(pool)
	store := postgresadapter.New(pool)
	return Provided{
		ImageReferences: store.ImageReferences(),
		Purger:          store.Purger(),
		AssetParents:    store, WorkspaceRoles: store, WorkspaceRolesMany: store, WorkspaceDirectory: directory,
		WorkspaceLocks: directory, WorkspaceMembers: directory, WorkspaceMemberDirectory: directory, store: store,
	}
}

// AccountState is the account state the Accounts port hands over: bootstrap
// converts identity's into it (M3 design 6.5).
type AccountState = app.AccountState

// PublicProfile is the profile the MemberProfiles port hands over: bootstrap
// converts identity's into it (M3 design 6.5).
type PublicProfile = app.PublicProfile

// InvitationMACPurpose is the purpose of the invitation MAC that bootstrap
// asks identity's keys for: its key's HKDF info is "nerve
// workspace-invitation mac v1" (M3 design 3.8).
const InvitationMACPurpose = "workspace-invitation"

// Deps are what bootstrap gives the module (M3 design 6.6, step 5).
type Deps struct {
	MemberAvatars app.MemberAvatarReader
	Images        app.ImageReader
	ImageBindings app.ImageBindings
	Events        shared.EventPublisher
	// Ports are Provide's.
	Ports Provided
	Tx    shared.TxManager
	// ReadTx supplies the read-only snapshot transactions, each its own, of
	// the reads that sign images.
	ReadTx     shared.TxManager
	Clock      app.Clock
	Logger     *slog.Logger
	Authorizer shared.Authorizer
	// Accounts is identity's Accounts, converted (bootstrap/workspace_ports.go).
	Accounts app.Accounts
	// Profiles is identity's PublicProfiles, converted (bootstrap/workspace_ports.go).
	Profiles app.MemberProfiles
	// InvitationMAC is identity's MAC of InvitationMACPurpose.
	InvitationMAC app.InvitationMAC
	// CallerLock is identity's credential lock (identity.Provide).
	CallerLock app.CallerLock
	// CallerAccountLock is the same lock, its answer converted (bootstrap/workspace_ports.go).
	CallerAccountLock app.CallerAccountLock
	// CallerCheck is its check without the lock (identity.Provide).
	CallerCheck app.CallerCheck
	// Projects is the project module's Cascade (project.New).
	Projects app.ProjectCascade
	// CreationEnabled is workspace.creation_enabled (M3 design 3.11).
	CreationEnabled bool
}

// Module is the wired workspace module.
type Module struct {
	create          *app.CreateWorkspace
	update          *app.UpdateWorkspace
	deleteWorkspace *app.DeleteWorkspace
	leave           *app.LeaveWorkspace

	members     *app.ListWorkspaceMembers
	assets      *app.AssetAccess
	uc          httpadapter.UseCases
	signup      *app.SignupInvitations
	deactivator Deactivator
}

// SignupInvitations checks the invitation a registration names while
// sign-up is closed (M3 design 3.8): bootstrap's signup policy asks it.
type SignupInvitations interface {
	// Allows reports whether token is the link of the invitation id,
	// pending, to email, normalized. Every other case is the same false.
	Allows(ctx context.Context, email string, id uuid.UUID, token string) (bool, error)
}

// New wires the module's use cases and its HTTP side from d; nothing is
// registered or injected after it (M3 design 6.6).
func New(d Deps) *Module {
	store := d.Ports.store
	deactivator := NewDeactivator(DeactivatorDeps{Ports: d.Ports, Clock: d.Clock, Projects: d.Projects})
	members := app.NewListWorkspaceMembers(app.ListMembersDeps{Members: store, Profiles: d.Profiles, Auth: d.Authorizer, Caller: d.CallerCheck,
		Images: d.MemberAvatars, ReadTx: d.ReadTx, Clock: d.Clock})
	create := app.NewCreateWorkspace(app.CreateWorkspaceDeps{
		Accounts: d.Accounts, Workspaces: store, Tx: d.Tx, Clock: d.Clock, Logger: d.Logger, Enabled: d.CreationEnabled,
	})
	update := app.NewUpdateWorkspace(app.UpdateWorkspaceDeps{Workspaces: store, Auth: d.Authorizer, Caller: d.CallerLock, Images: d.Images, Bindings: d.ImageBindings, Tx: d.Tx, Clock: d.Clock})
	deleteWorkspace := app.NewDeleteWorkspace(app.DeleteWorkspaceDeps{Workspaces: store, Projects: d.Projects, Auth: d.Authorizer, Tx: d.Tx, Clock: d.Clock, Events: d.Events, Logger: d.Logger})
	leave := app.NewLeaveWorkspace(app.LeaveWorkspaceDeps{Workspaces: store, Profiles: d.Profiles, Projects: d.Projects, Auth: d.Authorizer, Tx: d.Tx, Clock: d.Clock})
	return &Module{create: create, update: update, deleteWorkspace: deleteWorkspace, leave: leave,
		members: members, assets: app.NewAssetAccess(d.Authorizer), signup: app.NewSignupInvitations(store, d.InvitationMAC), deactivator: deactivator, uc: httpadapter.UseCases{
			ListWorkspaces:  app.NewListWorkspaces(app.ListWorkspacesDeps{Workspaces: store, Caller: d.CallerCheck, Images: d.Images, ReadTx: d.ReadTx, Clock: d.Clock}),
			CreateWorkspace: create,
			GetWorkspace:    app.NewGetWorkspace(app.GetWorkspaceDeps{Workspaces: store, Auth: d.Authorizer, Caller: d.CallerCheck, Images: d.Images, ReadTx: d.ReadTx, Clock: d.Clock}),
			UpdateWorkspace: update,
			DeleteWorkspace: deleteWorkspace,
			Leave:           leave,
			ListMembers:     members,
			UpdateMember: app.NewUpdateWorkspaceMember(app.UpdateMemberDeps{Members: store, Projects: d.Projects, Profiles: d.Profiles, Auth: d.Authorizer,
				Caller: d.CallerLock, Images: d.MemberAvatars, Tx: d.Tx, Clock: d.Clock}),
			RemoveMember:      app.NewRemoveWorkspaceMember(app.RemoveMemberDeps{Members: store, Profiles: d.Profiles, Projects: d.Projects, Auth: d.Authorizer, Tx: d.Tx, Clock: d.Clock}),
			CheckSlug:         app.NewCheckSlug(store),
			GetPreferences:    app.NewGetWorkspacePreferences(store, d.Authorizer),
			UpdatePreferences: app.NewUpdateWorkspacePreferences(store, d.Authorizer, d.Tx, d.Clock),
			ListInvitations:   app.NewListWorkspaceInvitations(store, d.Authorizer, d.InvitationMAC),
			CreateInvitations: app.NewCreateWorkspaceInvitations(app.CreateInvitationsDeps{
				Caller: d.CallerLock, Invitations: store, Profiles: d.Profiles, Auth: d.Authorizer, Tx: d.Tx, Clock: d.Clock, MAC: d.InvitationMAC,
			}),
			GetInvitation:    app.NewGetWorkspaceInvitation(app.GetInvitationDeps{Invitations: store, Images: d.Images, ReadTx: d.ReadTx, MAC: d.InvitationMAC}),
			UpdateInvitation: app.NewUpdateWorkspaceInvitation(app.UpdateInvitationDeps{Invitations: store, Auth: d.Authorizer, Tx: d.Tx, Clock: d.Clock, MAC: d.InvitationMAC}),
			DeleteInvitation: app.NewDeleteWorkspaceInvitation(store, d.Authorizer, d.Tx, d.Clock),
			AcceptInvitation: app.NewAcceptWorkspaceInvitation(app.AcceptInvitationDeps{Caller: d.CallerAccountLock, Images: d.Images,
				Invitations: store, Projects: d.Projects, Tx: d.Tx, Clock: d.Clock, MAC: d.InvitationMAC,
			}),
			DeclineInvitation: app.NewDeclineWorkspaceInvitation(app.DeclineInvitationDeps{Accounts: d.Accounts, Invitations: store, Tx: d.Tx, Clock: d.Clock, MAC: d.InvitationMAC}),
		}}
}

// Register mounts the module's API on router behind api's middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc)
}

// PublicOperations are the module's routes that need no token.
func (m *Module) PublicOperations() []string {
	return httpadapter.PublicOperations()
}

// SignupInvitations is the check of a registration's invitation, for
// identity's SignupPolicy (M3 design 6.6 step 6).
func (m *Module) SignupInvitations() SignupInvitations {
	return m.signup
}

// Deactivator is the ending of a deactivated account's memberships, for
// identity's MembershipDeactivator (M3 design 3.9, 6.6 step 6).
func (m *Module) Deactivator() Deactivator {
	return m.deactivator
}

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}

// ReservedSlugs is the reserved list (M3 design 3.10): bootstrap holds its
// server section equal to the top-level paths the server answers itself.
func ReservedSlugs() domain.ReservedSlugs {
	return domain.Reserved()
}
