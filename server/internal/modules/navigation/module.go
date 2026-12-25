// Package navigation is the saved views module (M7 design 3.7, 4): it owns
// the issue_views table, each row a saved view, a project's or, without a
// project, a workspace's: its name, description, icon and the list
// settings it shows its work items with, and its owner. Its API
// (api/modules/navigation.yaml) lists a project's and a workspace's views,
// creates them, and reads, changes and deletes one by its id (P3b spec
// 2.4, 2.5). It owns the user_favorites table too, each row one account's
// favorite in a workspace (M7 design 3.8, P3c spec 2.3), which its API
// lists, creates, changes and deletes for that account alone (P3c spec
// 2.4, 2.7). A cycle's or a module's deletion or archive, a project's
// archive and a view's deletion take, in their transactions, every
// account's favorites of it with them (P3c spec 2.6). It owns the
// user_recent_visits table too, each row one account's latest visit of a
// work item or a project in a workspace, at most 20 undeleted ones (M7
// design 3.9, P3d spec 2.3), which its API records and lists for that
// account alone (P3d spec 2.4, 2.7); a work item's deletion takes, in its
// transaction, every account's recent visits of it with it (P3d spec 2.6).
// A project's or a workspace's deletion
// enqueues, in its transaction, the deletion of each deleted project's
// views, favorites and recent visits and of the workspace's own views and
// favorites (P3b spec 2.7, P3c spec 2.6, P3d spec 2.6); the 60-day purge
// removes the deleted ones, the favorites after the views and the recent
// visits last (Provide).
package navigation

import (
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/http"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Provided are the adapters bootstrap builds before wiring the modules.
type Provided struct {
	Purger *purge.Purger
	store  *postgresadapter.Store
}

// Provide builds, over pool, the navigation module's purge: the views,
// then the favorites (P3c spec 2.6), then the recent visits (P3d spec
// 2.6). No other table references any of them, a folder's favorites
// referencing the folder within its own table, so the module purges before
// the issue module (M7 design 4.3, P3b spec 2.7).
// And the store its subscribers write through in the publishing
// transaction: the favorites' cascades and the forgetting of a deleted work
// item's recent visits (Subscribers).
func Provide(pool *pgxpool.Pool) Provided {
	store := postgresadapter.New(pool)
	return Provided{
		Purger: purge.New([]purge.Step{
			{Table: "issue_views", Delete: store.PurgeIssueViews},
			{Table: "user_favorites", Delete: store.PurgeUserFavorites},
			{Table: "user_recent_visits", Delete: store.PurgeUserRecentVisits},
		}),
		store: store,
	}
}

// ProjectFacts are the facts of a project the module reads (Projects):
// bootstrap converts project's NavigationFacts into them.
type ProjectFacts = app.ProjectFacts

// ProjectGrant, ProjectTarget and PlanningTarget are the values the
// favorites' ports answer (P3c spec 2.5): bootstrap converts access's
// grants, project's and planning's navigation targets into them.
type (
	ProjectGrant   = app.ProjectGrant
	ProjectTarget  = app.ProjectTarget
	PlanningTarget = app.PlanningTarget
)

// IssuePlace and IssueSummary are the values the recent visits' Issues
// answer (P3d spec 2.5, R3): bootstrap converts issue's
// NavigationIssuePlace and NavigationIssue into them.
type (
	IssuePlace   = app.IssuePlace
	IssueSummary = app.IssueSummary
)

// Deps are what the module needs.
type Deps struct {
	Pool *pgxpool.Pool
	// Tx are the transactions of the views' and the favorites' writes and
	// of the recent visits' recordings, which enter no write gate (P3b spec
	// 2.4, P3c spec 2.4, P3d spec 2.4): each lock wait at most
	// database.lock_timeout, answered server_busy past it
	// (bootstrap/transactions.go).
	Tx shared.TxManager
	// ReadTx supplies the reads' read-only snapshot transactions, each its
	// own.
	ReadTx     shared.TxManager
	Clock      app.Clock
	Authorizer shared.Authorizer
	// Projects are project's NavigationProjects, converted
	// (bootstrap/navigation_ports.go).
	Projects app.Projects
	// Workspaces are workspace's WorkspaceDirectory, converted
	// (bootstrap/navigation_ports.go).
	Workspaces app.Workspaces
	// Readable is access's ReadableProjects, ProjectTargets project's
	// NavigationTargets and PlanningTargets planning's, each converted
	// (bootstrap/navigation_ports.go): the projects a caller reads, and the
	// targets favorites name (P3c spec 2.5).
	Readable        app.Readable
	ProjectTargets  app.ProjectTargets
	PlanningTargets app.PlanningTargets
	// Issues are issue's NavigationIssues, converted
	// (bootstrap/navigation_ports.go): where the work items recent visits
	// name are, and what a caller sees of them now (P3d spec 2.5, R3).
	Issues app.Issues
	// ListSettings and WorkspaceListSettings check a project's and a
	// workspace's views' words: the issue module's two, as issue.Provide
	// offers them (P3b spec 2.4).
	ListSettings, WorkspaceListSettings app.ListSettings
	// JobTx runs the deletion job's short transactions: each lock wait at
	// most database.lock_timeout, no write gate, and a lock failure kept
	// as PostgreSQL's for River's retry (bootstrap/transactions.go).
	JobTx shared.TxManager
	// RuntimeNow is the monotonic clock of the deletion job's budget.
	RuntimeNow   func() time.Time
	DeleteBatch  int
	DeleteBudget time.Duration
	Logger       *slog.Logger
}

// Module is the navigation module.
type Module struct {
	uc           httpadapter.UseCases
	deleteRows   *app.DeleteRows
	deleteBudget time.Duration
	logger       *slog.Logger
}

// New builds the module from d: the views' use cases, and the favorites',
// whose list reads in a snapshot of its own and whose writes take their
// locks through FavoriteLocks, beside the views' Locks (P3c spec 2.8); both
// read the favorites' targets through the one Targets. And the recent
// visits', whose list reads in a snapshot of its own and whose recording
// takes its locks through RecentVisitLocks (P3d spec 2.8); both read the
// visits' targets through the one RecentTargets.
func New(d Deps) *Module {
	store := postgresadapter.New(d.Pool)
	reads := app.NewReads(d.Workspaces, d.Projects, store, d.Authorizer, d.ReadTx)
	writes := app.WriteDeps{Locks: app.NewLocks(d.Workspaces, d.Projects, store, store, d.Authorizer, d.Tx), Views: store, Favorites: store,
		Clock: d.Clock, Words: app.Words{Project: d.ListSettings, Workspace: d.WorkspaceListSettings}}
	targets := app.Targets{Readable: d.Readable, Projects: d.ProjectTargets, Planning: d.PlanningTargets, Views: store}
	favorites := app.FavoriteWriteDeps{Locks: app.NewFavoriteLocks(d.Workspaces, d.Projects, store, store, targets, d.Authorizer, d.Tx),
		Favorites: store, Clock: d.Clock}
	recent := app.RecentTargets{Readable: d.Readable, Projects: d.ProjectTargets, Issues: d.Issues}
	return &Module{
		uc: httpadapter.UseCases{
			ListProjectViews: app.NewListProjectViews(reads), ListWorkspaceViews: app.NewListWorkspaceViews(reads), GetView: app.NewGetView(reads),
			CreateProjectView: app.NewCreateProjectView(writes), CreateWorkspaceView: app.NewCreateWorkspaceView(writes),
			UpdateView: app.NewUpdateView(writes), DeleteView: app.NewDeleteView(writes),
			ListFavorites: app.NewListFavorites(app.ListFavoritesDeps{Workspaces: d.Workspaces, Authorizer: d.Authorizer, Favorites: store,
				Targets: targets, Tx: d.ReadTx}),
			CreateFavorite: app.NewCreateFavorite(favorites), UpdateFavorite: app.NewUpdateFavorite(favorites),
			DeleteFavorite: app.NewDeleteFavorite(favorites),
			RecordRecentVisit: app.NewRecordRecentVisit(app.RecordRecentVisitDeps{
				Locks: app.NewRecentVisitLocks(d.Workspaces, d.Projects, recent, store, d.Authorizer, d.Tx), Visits: store, Clock: d.Clock}),
			ListRecentVisits: app.NewListRecentVisits(app.ListRecentVisitsDeps{Workspaces: d.Workspaces, Authorizer: d.Authorizer, Visits: store,
				Targets: recent, Tx: d.ReadTx}),
		},
		deleteRows: app.NewDeleteRows(app.DeleteRowsDeps{Views: store, Favorites: store, RecentVisits: store, Tx: d.JobTx,
			RuntimeNow: d.RuntimeNow, Batch: d.DeleteBatch, Budget: d.DeleteBudget}),
		deleteBudget: d.DeleteBudget, logger: d.Logger,
	}
}

// Register mounts the module's routes on router behind api's middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc)
}

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}
