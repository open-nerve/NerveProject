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
// (ProjectMembershipCounts), the issue module the project's lock, numbers
// and catalogs (IssueProjects), and the notification module the names of a
// work item's project and state (NotificationNames) and the identifiers of
// the projects of the work items a page of notifications names
// (NotificationIdentifiers), and the navigation module a project's facts
// and its lock (NavigationProjects) and the projects favorites name
// (NavigationTargets). Its WebhookRenderer renders a project for a
// webhook's delivery, as the webhook's owner reads it.
package project

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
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

// IssueProjects is what the issue module asks of a project (M4 design
// 6.5): its gate (ProjectGate's Find, Lock and LockMany), its work items'
// numbers (Sequences), and its states', labels' and members' catalogs
// (StateCatalog, LabelCatalog, ProjectMembers), for its writes; a
// workspace's projects' identifiers (ProjectIdentifiers), for a read by
// identifier; ordinary and historical memberships; and complete
// state and label catalogs for lists. Each reads, or locks, in the transaction
// ctx carries. Write catalogs are read under the project's lock, which every
// write of a state, a label or a membership holds too, so they stay as
// read until the write commits (M4 design 3.5).
type IssueProjects interface {
	// AssetProject reads the undeleted project id, archived or not, in one
	// statement and without a lock of its own: whether it is archived and
	// whether its intake is turned on (M7 P2c spec 2.4). The asset path
	// reads it under the project's lock it already holds. found is false
	// when there is none.
	AssetProject(ctx context.Context, id uuid.UUID) (p AssetProject, found bool, err error)
	// DeletedIssueProjects reads real deletion times without locking; absent IDs are omitted.
	DeletedIssueProjects(context.Context, []uuid.UUID) (map[uuid.UUID]time.Time, error)
	// AllUndeletedIssueProjectIDs is the complete retention directory, in id order.
	AllUndeletedIssueProjectIDs(context.Context) ([]uuid.UUID, error)
	// UndeletedIssueProjectIDs includes archived projects and ignores caller membership.
	UndeletedIssueProjectIDs(context.Context, uuid.UUID) ([]uuid.UUID, error)
	// ShareIssueProjects locks the undeleted rows once, ascending, FOR SHARE.
	ShareIssueProjects(context.Context, []uuid.UUID) (map[uuid.UUID]uuid.UUID, error)
	// VisibleIssueProjects reads active, undeleted memberships in undeleted,
	// unarchived projects, using the project role for guest scope.
	VisibleIssueProjects(ctx context.Context, workspaceID, actorID uuid.UUID) ([]VisibleIssueProject, error)
	// IntakeIssueProjects reads which of the projects ids are undeleted,
	// unarchived and have their intake turned on, in id order, without
	// reading any membership (M7 P2b spec 2.6).
	IntakeIssueProjects(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error)
	// IssueListStates reads complete undeleted non-triage state catalogs.
	IssueListStates(ctx context.Context, projectIDs []uuid.UUID) ([]IssueState, error)
	// IssueListLabels reads complete undeleted label catalogs.
	IssueListLabels(ctx context.Context, projectIDs []uuid.UUID) ([]IssueLabel, error)
	// HistoricalIssueProjects reads active memberships, including deleted or archived projects.
	HistoricalIssueProjects(ctx context.Context, workspaceID, actorID uuid.UUID) ([]HistoricalIssueProject, error)
	// IssueMentionMembers reads active candidates and their effective guest scope.
	IssueMentionMembers(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) ([]IssueMemberVisibility, error)
	// ProjectWorkspace is the workspace of the undeleted project id,
	// archived or not, read without a lock; found is false when there is
	// none.
	ProjectWorkspace(ctx context.Context, id uuid.UUID) (workspaceID uuid.UUID, found bool, err error)
	// LockIssueProject locks the undeleted project id FOR NO KEY UPDATE,
	// its workspace not locked, and answers it; found is false when there
	// is none, also when it was deleted while the lock waited.
	LockIssueProject(ctx context.Context, id uuid.UUID) (p IssueProject, found bool, err error)
	// LockIssueProjects locks the undeleted projects among ids so, in one
	// statement, in id order, and answers them by id; one deleted while
	// the lock waited is not among them.
	LockIssueProjects(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]IssueProject, error)
	// NextIssueSequence takes the project's next work-item number.
	NextIssueSequence(ctx context.Context, id uuid.UUID) (int, error)
	// IssueStates reads the project's undeleted states, its triage state
	// too, in id order.
	IssueStates(ctx context.Context, projectID uuid.UUID) ([]IssueState, error)
	// IssueLabels reads those of ids that are the project's undeleted
	// labels, in id order.
	IssueLabels(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) ([]IssueLabel, error)
	// ActiveRoles reads the project roles of those of the accounts ids
	// that are its active members, by account.
	ActiveRoles(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]shared.Role, error)
	// ProjectIdentifiers reads the workspace's undeleted projects, archived
	// or not, each with its identifier, in id order, without a lock.
	ProjectIdentifiers(ctx context.Context, workspaceID uuid.UUID) ([]IssueProjectIdentifier, error)
}

// PlanningProjects is what the planning module asks of a project (M6 P1
// spec 2.1): its facts without a lock, for a read and a write's checks
// before its lock; the same facts under the project's FOR NO KEY UPDATE,
// the first lock of a planning write (M6 design 6); and under its FOR
// SHARE, the lock of a change of one's own display settings on a cycle's or
// a module's page (M6 P3b spec R6). found is false for a project that is
// not there or is deleted, also one deleted while the lock waited. And the
// active project roles of accounts, which a module's lead and members are
// held to (M6 P2 spec R5), the read IssueProjects answers a work item's
// assignees with; and the project's states, whose groups a cycle's or a
// module's progress counts its work items by (M6 P4 spec R2), the read
// IssueProjects answers a work item's states with.
type PlanningProjects interface {
	PlanningFacts(ctx context.Context, id uuid.UUID) (f PlanningFacts, found bool, err error)
	LockPlanning(ctx context.Context, id uuid.UUID) (f PlanningFacts, found bool, err error)
	SharePlanning(ctx context.Context, id uuid.UUID) (f PlanningFacts, found bool, err error)
	// ActiveRoles reads the project roles of those of the accounts ids
	// that are its active members, by account.
	ActiveRoles(ctx context.Context, projectID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]shared.Role, error)
	// IssueStates reads the project's undeleted states, its triage state
	// too, in id order.
	IssueStates(ctx context.Context, projectID uuid.UUID) ([]IssueState, error)
}

// PlanningFacts is the value PlanningProjects hands over: bootstrap converts
// it into planning's.
type PlanningFacts = app.PlanningFacts

// NavigationProjects is what the navigation module asks of a project (M7
// P3b spec 2.1, 2.6): its facts without a lock, for a read and a view
// write's checks before its locks; and the same facts under the project's
// FOR SHARE, the project's lock of a view's write, which the write takes
// after its workspace's FOR SHARE. found is false for a project that is not
// there or is deleted, also one deleted while the lock waited; an archived
// project is found.
type NavigationProjects interface {
	NavigationFacts(ctx context.Context, id uuid.UUID) (f NavigationFacts, found bool, err error)
	ShareNavigation(ctx context.Context, id uuid.UUID) (f NavigationFacts, found bool, err error)
}

// NavigationFacts is the value NavigationProjects hands over: bootstrap
// converts it into navigation's.
type NavigationFacts = app.NavigationFacts

// IssueProject, IssueState, IssueLabel, IssueProjectIdentifier and
// AssetProject are the values IssueProjects hands over: bootstrap converts
// them into issue's (M4 design 6.5).
type (
	AssetProject           = app.AssetProject
	HistoricalIssueProject = app.HistoricalIssueProject
	VisibleIssueProject    = app.VisibleIssueProject
	IssueMemberVisibility  = app.IssueMemberVisibility
	IssueProject           = app.IssueProject
	IssueState             = app.IssueState
	IssueLabel             = app.IssueLabel
	IssueProjectIdentifier = app.IssueProjectIdentifier
)

// Provided are the adapters project offers the other modules. They depend
// on the pool alone, so bootstrap builds them before any module (M3 design
// 6.6, step 2).
type Provided struct {
	ImageReferences         ImageReferences
	AssetParents            AssetParents
	Purger                  *purge.Purger
	ArchivePolicies         ArchivePolicies
	ProjectAccess           ProjectAccess
	ProjectAccessMany       ProjectAccessMany
	MemberProjectAccess     MemberProjectAccess
	ProjectMembershipCounts ProjectMembershipCounts
	IssueProjects           IssueProjects
	PlanningProjects        PlanningProjects
	NavigationProjects      NavigationProjects
	NavigationTargets       NavigationTargets
	NotificationNames       NotificationNames
	NotificationIdentifiers NotificationIdentifiers
}

// Provide builds project's adapters for the other modules.
func Provide(pool *pgxpool.Pool, protected []postgres.ProtectedReference) Provided {
	store := postgresadapter.NewPurgeStore(pool, protected)
	return Provided{
		ImageReferences: ImageReferences{rows: store},
		Purger: purge.New([]purge.Step{
			{Table: "project_user_properties", Delete: store.PurgeProjectUserProperties},
			{Table: "project_members", Delete: store.PurgeProjectMembers},
			{Table: "labels", Delete: store.PurgeLabels},
			{Table: "states", Protected: true, Delete: store.PurgeStates},
			{Table: "projects", Protected: true, Delete: store.PurgeProjects},
		}),
		AssetParents: store, ArchivePolicies: store, ProjectAccess: store, ProjectAccessMany: store, MemberProjectAccess: store,
		ProjectMembershipCounts: store, IssueProjects: store, PlanningProjects: store, NavigationProjects: store, NotificationNames: store,
		NotificationIdentifiers: store, NavigationTargets: store,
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
	// (bootstrap/ports.go).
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
		DeleteProject:       app.NewDeleteProject(store, d.Events, locks, d.Tx, d.Clock),
		GetPreferences:      app.NewGetProjectPreferences(store, d.Authorizer),
		UpdatePreferences:   app.NewUpdateProjectPreferences(store, locks, d.Tx, d.Clock, d.ListSettings),
		ListMembers:         app.NewListProjectMembers(store, d.Authorizer),
		AddMembers:          app.NewAddProjectMembers(app.AddMembersDeps{Locks: locks, Projects: store, Tx: d.Tx, Clock: d.Clock}),
		JoinProject:         app.NewJoinProject(app.JoinProjectDeps{Projects: store, Locks: locks, Tx: d.Tx, Clock: d.Clock, Caller: d.Caller, Images: d.Images}),
		UpdateMember:        app.NewUpdateProjectMember(locks, store, d.Tx, d.Clock),
		RemoveMember:        app.NewRemoveProjectMember(locks, store, d.Tx, d.Clock),
		LeaveProject:        app.NewLeaveProject(locks, store, d.Tx, d.Clock),
		ListStates:          app.NewListStates(store, d.Authorizer),
		CreateState:         app.NewCreateState(locks, store, d.Tx, d.Clock),
		UpdateState:         app.NewUpdateState(locks, store, d.Tx, d.Clock),
		DeleteState:         app.NewDeleteState(locks, store, d.Issues, d.Tx, d.Clock),
		MarkDefaultState:    app.NewMarkDefaultState(locks, store, d.Tx, d.Clock),
		ListWorkspaceStates: app.NewListWorkspaceStates(d.Workspaces, store, d.Authorizer),
		ListWorkspaceLabels: app.NewListWorkspaceLabels(d.Workspaces, store, d.Authorizer),
		ListLabels:          app.NewListLabels(store, d.Authorizer),
		CreateLabel:         app.NewCreateLabel(locks, store, d.Tx, d.Clock),
		UpdateLabel:         app.NewUpdateLabel(locks, store, d.Tx, d.Clock),
		DeleteLabel:         app.NewDeleteLabel(locks, store, d.Issues, d.Tx, d.Clock),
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
