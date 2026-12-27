// Package project is the projects module (M3 design 3.3, 6.3): projects,
// their members, their states, their labels and each member's display
// settings. It brings listing, creating, reading, changing, archiving and
// deleting projects, checking an identifier, listing, adding and joining
// the members, changing a member's role, removing a member and leaving,
// each member's display settings, listing, creating, changing and deleting
// a project's states and making one its default, listing the states of a
// workspace's projects one is a member of, listing, creating, changing and
// deleting a project's labels, carries out the workspace module's cascades
// on the projects (ProjectCascade), and offers the access module its reads
// of a project (ProjectAccess, ProjectAccessMany) and of the projects an
// account is a member of (MemberProjectAccess), the workspace module its
// count of an account's ended project memberships
// (ProjectMembershipCounts), every module that names a project the reads and
// the locks of it by its id (Projects) and its members, catalogs and
// directory (module_projects.go), the notification module the names of a work
// item's state (NotificationStates), and the navigation module the projects
// favorites name (NavigationTargets). Its WebhookRenderer renders a project
// for a webhook's delivery, as the webhook's owner reads it.
package project

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/purge"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Cascade is what the workspace module's writes ask of the projects:
// workspace's ProjectCascade port (M3 design 3.3). Each method runs in the
// caller's transaction, which ctx carries, writes by and now into the rows
// it changes, and returns a failure as itself, so the caller's whole write
// rolls back.
type Cascade interface {
	// LockWorkspaceProjects locks the workspace's undeleted projects FOR NO
	// KEY UPDATE in id order and returns their ids: deleteWorkspace's lock
	// of its projects, before it reads its moment (M4 design 3.5).
	LockWorkspaceProjects(ctx context.Context, workspaceID uuid.UUID) ([]uuid.UUID, error)
	// DeleteWorkspaceProjects soft-deletes the workspace's M3 project rows.
	DeleteWorkspaceProjects(ctx context.Context, workspaceID uuid.UUID, by uuid.UUID, now time.Time) error
	// DemoteToGuest makes userID a guest in each of the workspace's projects
	// he has a membership of, ended ones too.
	DemoteToGuest(ctx context.Context, workspaceID, userID, by uuid.UUID, now time.Time) error
	// EndMemberships ends userID's active memberships of the workspaces'
	// projects, found when it is called and locked in the projects' id
	// order across the workspaces; project.sole_admin, and nothing ended,
	// when he is the only active admin of one that has other active members.
	EndMemberships(ctx context.Context, workspaceIDs []uuid.UUID, userID, by uuid.UUID, now time.Time) error
}

// CascadeDeps are what a composition that wants the cascade alone gives
// it (M3 design 6.3, 6.6).
type CascadeDeps struct {
	Pool *pgxpool.Pool
}

// NewCascade builds the module's Cascade alone, on the pool: for the
// command line, whose `nerve users deactivate` ends memberships through it
// and builds no HTTP side (M3 design 6.3, 6.6). New builds its own through
// it.
func NewCascade(d CascadeDeps) Cascade {
	store := postgresadapter.New(d.Pool)
	return app.NewCascade(store, store, store, store)
}

// ProjectAccess reads a project for the access module's decision (M3
// design 6.5): the facts of the undeleted project projectID, archived or
// not, for userID; found is false for a project that does not exist or is
// deleted. It reads in the transaction ctx carries.
type ProjectAccess interface {
	ProjectFacts(ctx context.Context, projectID, userID uuid.UUID) (f AccessFacts, found bool, err error)
}

// AccessFacts are the facts ProjectAccess hands over: bootstrap converts
// them into access's value (M3 design 6.5).
type AccessFacts = app.AccessFacts

// ProjectAccessMany reads a project for the access module's decisions of
// many accounts at once (M7 P1b spec 2.7): ProjectAccess's facts of the
// undeleted project projectID, and the project roles of those of ids that
// are its active members; found is false for a project that does not exist
// or is deleted. It reads in the transaction ctx carries.
type ProjectAccessMany interface {
	ProjectFactsMany(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) (f AccessFactsMany, found bool, err error)
}

// AccessFactsMany are the facts ProjectAccessMany hands over: bootstrap
// converts them into access's value.
type AccessFactsMany = app.AccessFactsMany

// MemberProjectAccess reads the projects of a workspace an account is an
// active member of, for the access module's ReadableProjects (M7 P1c spec
// 2.5): ProjectAccess's facts of each undeleted project of workspaceID,
// archived or not, that userID is an active member of, with his project
// role, in id order. It reads in the transaction ctx carries.
type MemberProjectAccess interface {
	MemberProjectFacts(ctx context.Context, workspaceID, userID uuid.UUID) ([]MemberAccessFacts, error)
}

// MemberAccessFacts are the facts MemberProjectAccess hands over of each
// project: bootstrap converts them into access's value.
type MemberAccessFacts = app.MemberAccessFacts

// ProjectMembershipCounts counts an account's memberships of a workspace's
// projects, for the workspace module's reactivate-member (M3 design 3.11,
// 6.5): CountInactive is the number of userID's ended, undeleted
// memberships of the workspace's projects, read without a lock.
type ProjectMembershipCounts interface {
	CountInactive(ctx context.Context, workspaceID, userID uuid.UUID) (int, error)
}

// Provided are the adapters project offers the other modules. They depend
// on the pool alone, so bootstrap builds them before any module (M3 design
// 6.6, step 2).
type Provided struct {
	// Projects, Members, Catalogs, Directory and IssueNumbers are what the
	// other modules' reads and writes under a project ask of it, by role
	// (module_projects.go).
	Projects                Projects
	Members                 Members
	Catalogs                Catalogs
	Directory               Directory
	IssueNumbers            IssueNumbers
	ImageReferences         purge.Referrer
	AssetParents            AssetParents
	Purger                  *purge.Purger
	ArchivePolicies         ArchivePolicies
	ProjectAccess           ProjectAccess
	ProjectAccessMany       ProjectAccessMany
	MemberProjectAccess     MemberProjectAccess
	ProjectMembershipCounts ProjectMembershipCounts
	NavigationTargets       NavigationTargets
	NotificationStates      NotificationStates
}

// Provide builds project's adapters for the other modules.
func Provide(pool *pgxpool.Pool, protected []purge.Reference) Provided {
	store := postgresadapter.New(pool)
	return Provided{
		Projects: store, Members: store, Catalogs: store, Directory: store, IssueNumbers: store,
		ImageReferences: store.ImageReferences(), AssetParents: store, Purger: store.Purger(protected), ArchivePolicies: store,
		ProjectAccess: store, ProjectAccessMany: store, MemberProjectAccess: store, ProjectMembershipCounts: store,
		NavigationTargets: store, NotificationStates: store,
	}
}

// Workspace is a workspace as the WorkspaceDirectory port hands it over:
// bootstrap converts workspace's DirectoryEntry into it (M3 design 6.5).
type Workspace = app.Workspace

// Deps are what bootstrap gives the module (M3 design 6.6, step 4).
type Deps struct {
	Caller        app.CallerLock
	CallerCheck   app.CallerCheck
	ImageGate     app.ImageGate
	ImageBindings app.ImageBindings
	Images        app.ImageReader
	Events        shared.EventPublisher
	Pool          *pgxpool.Pool
	Tx            shared.TxManager
	// ReadTx supplies the read-only snapshot transactions, each its own, of
	// the reads that sign images.
	ReadTx     shared.TxManager
	Clock      app.Clock
	Authorizer shared.Authorizer
	// Workspaces is workspace's WorkspaceDirectory, converted
	// (bootstrap/workspace_ports.go).
	Workspaces app.WorkspaceDirectory
	// Members is workspace's WorkspaceMembers (workspace.Provide).
	Members app.WorkspaceMembers
	// Issues is issue's IssueCascade (issue.Provide).
	Issues app.IssueCascade
	// ListSettings is issue's pure issue-list vocabulary validator (issue.Provide).
	ListSettings app.IssueListSettings
}

// Module is the wired project module.
type Module struct {
	assets          *app.AssetAccess
	cascade         Cascade
	uc              httpadapter.UseCases
	webhookRenderer httpadapter.WebhookRenderer
}

// New wires the module's use cases and its HTTP side from d; nothing is
// registered or injected after it (M3 design 6.6). bootstrap builds it
// before workspace, which takes its Cascade.
func New(d Deps) *Module {
	store := postgresadapter.New(d.Pool)
	locks := app.NewLocks(store, d.Workspaces, d.Members, d.Authorizer)
	webhookRenderer := httpadapter.NewWebhookRenderer(app.NewWebhookRender(app.WebhookRenderDeps{Rows: store, Projects: store, Auth: d.Authorizer}))
	return &Module{assets: app.NewAssetAccess(store, d.Authorizer), cascade: NewCascade(CascadeDeps{Pool: d.Pool}), webhookRenderer: webhookRenderer, uc: httpadapter.UseCases{
		CreateProject: app.NewCreateProject(app.CreateProjectDeps{
			Workspaces: d.Workspaces, Members: d.Members, Projects: store, Auth: d.Authorizer, Tx: d.Tx, Clock: d.Clock, Caller: d.Caller, Bindings: d.ImageBindings, Images: d.Images, Events: d.Events,
		}),
		ListProjects:        app.NewListProjects(app.ListProjectsDeps{Workspaces: d.Workspaces, Projects: store, Auth: d.Authorizer, Caller: d.CallerCheck, Images: d.Images, ReadTx: d.ReadTx, Clock: d.Clock}),
		GetProject:          app.NewGetProject(app.GetProjectDeps{Projects: store, Auth: d.Authorizer, Caller: d.CallerCheck, Images: d.Images, ReadTx: d.ReadTx, Clock: d.Clock}),
		CheckIdentifier:     app.NewCheckProjectIdentifier(d.Workspaces, store, d.Authorizer),
		UpdateProject:       app.NewUpdateProject(app.UpdateProjectDeps{Projects: store, Locks: locks, Tx: d.Tx, Clock: d.Clock, Caller: d.Caller, Gate: d.ImageGate, Bindings: d.ImageBindings, Images: d.Images, Events: d.Events}),
		ArchiveProject:      app.NewArchiveProject(app.ArchiveProjectDeps{Projects: store, Locks: locks, Tx: d.Tx, Clock: d.Clock, Caller: d.Caller, Images: d.Images, Events: d.Events}),
		UnarchiveProject:    app.NewUnarchiveProject(app.ArchiveProjectDeps{Projects: store, Locks: locks, Tx: d.Tx, Clock: d.Clock, Caller: d.Caller, Images: d.Images, Events: d.Events}),
		DeleteProject:       app.NewDeleteProject(app.DeleteProjectDeps{Projects: store, Events: d.Events, Locks: locks, Tx: d.Tx, Clock: d.Clock}),
		GetPreferences:      app.NewGetProjectPreferences(store, d.Authorizer),
		UpdatePreferences:   app.NewUpdateProjectPreferences(app.UpdatePreferencesDeps{Preferences: store, Locks: locks, Tx: d.Tx, Clock: d.Clock, Settings: d.ListSettings}),
		ListMembers:         app.NewListProjectMembers(store, d.Authorizer),
		AddMembers:          app.NewAddProjectMembers(app.AddMembersDeps{Locks: locks, Projects: store, Tx: d.Tx, Clock: d.Clock}),
		JoinProject:         app.NewJoinProject(app.JoinProjectDeps{Projects: store, Locks: locks, Tx: d.Tx, Clock: d.Clock, Caller: d.Caller, Images: d.Images}),
		UpdateMember:        app.NewUpdateProjectMember(locks, store, d.Tx, d.Clock),
		RemoveMember:        app.NewRemoveProjectMember(locks, store, d.Tx, d.Clock),
		LeaveProject:        app.NewLeaveProject(locks, store, d.Tx, d.Clock),
		ListStates:          app.NewListStates(store, d.Authorizer),
		CreateState:         app.NewCreateState(locks, store, d.Tx, d.Clock),
		UpdateState:         app.NewUpdateState(locks, store, d.Tx, d.Clock),
		DeleteState:         app.NewDeleteState(app.DeleteStateDeps{Locks: locks, States: store, Issues: d.Issues, Tx: d.Tx, Clock: d.Clock}),
		MarkDefaultState:    app.NewMarkDefaultState(locks, store, d.Tx, d.Clock),
		ListWorkspaceStates: app.NewListWorkspaceStates(d.Workspaces, store, d.Authorizer),
		ListWorkspaceLabels: app.NewListWorkspaceLabels(d.Workspaces, store, d.Authorizer),
		ListLabels:          app.NewListLabels(store, d.Authorizer),
		CreateLabel:         app.NewCreateLabel(locks, store, d.Tx, d.Clock),
		UpdateLabel:         app.NewUpdateLabel(locks, store, d.Tx, d.Clock),
		DeleteLabel:         app.NewDeleteLabel(app.DeleteLabelDeps{Locks: locks, Labels: store, Issues: d.Issues, Tx: d.Tx, Clock: d.Clock}),
	}}
}

// Register mounts the module's API on router behind api's middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc)
}

// Cascade is the module's implementation of workspace's ProjectCascade.
func (m *Module) Cascade() Cascade {
	return m.cascade
}

// WebhookRenderer renders a project for a webhook's delivery as reader
// reads it, without a credential, in the transaction ctx carries, which
// the caller gives (M8 P2c spec 2.9, R6, R7): project's render port, which
// bootstrap dispatches to by the resource's kind. New builds it.
type WebhookRenderer interface {
	RenderProject(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error)
}

// WebhookRenderer is the module's render port.
func (m *Module) WebhookRenderer() WebhookRenderer { return m.webhookRenderer }

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}
