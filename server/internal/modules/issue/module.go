// Package issue is the work items module (M4 design 3.3, 6.2): it owns the
// work items' tables and brings creating, reading, by id or by identifier,
// changing, archiving, unarchiving and deleting a work item, subscribing
// the caller to it and unsubscribing him (M7 P1a spec 2.3), listing the
// work items under one and putting work items under it, and listing a
// work item's relations, relating it to others and deleting a relation.
// Project and workspace deletion events enqueue asynchronous work-item row
// deletion in the publishing transaction; a cycle's and a module's deletion
// events take the work items out of it there. Its IssueCascade port tells whether
// work items are in a state and takes deleted labels off them; its
// PlanningStats tells the planning module the facts of the work items of a
// project's cycles and modules, and its PlanningTransfer moves the
// unfinished work items of a cycle that has ended to another for it. Its
// NotificationIssues locks a work item's row, reads what the notification
// module's fan-out and deletions need of work items and hands over the
// guest rule the fan-out's recheck applies; its IssueRefs answers which of
// the work items a notification names a reader sees now, and its
// NavigationIssues where the work items a recent visit names are and which
// of them a caller sees now. Its WebhookRenderer renders a work item and a
// comment for a webhook's delivery, as the webhook's owner reads them.
package issue

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/content"
	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Cascade is what the project module's deletions ask of the work items:
// project's IssueCascade port (M4 design 3.3). Each method runs in the
// caller's transaction, which ctx carries, and returns a failure as
// itself, so the caller's whole write rolls back; one that deletes writes
// by and now into the rows it deletes.
type Cascade interface {
	// StateInUse reports whether an undeleted work item, archived or not,
	// is in the state (M4 design 3.6).
	StateInUse(ctx context.Context, stateID uuid.UUID) (bool, error)
	// DetachLabel soft-deletes the rows that put the labels on work items.
	DetachLabel(ctx context.Context, labelIDs []uuid.UUID, by uuid.UUID, now time.Time) error
}

// ListSettings validates saved list words without a directory or actor:
// a page's filters by key, and its display filters. Provided has two: a
// project list's, which a project view's words are, and a workspace view's
// (M7/P3b).
type ListSettings interface {
	Validate(map[string][]string, *shared.ListDisplayFilters) []shared.FieldError
}

// Provided are the adapters bootstrap builds before wiring consuming modules.
type Provided struct {
	AssetParents          AssetParents
	IssueCascade          Cascade
	ListSettings          ListSettings
	WorkspaceListSettings ListSettings
	IssueRefs             IssueRefs
	NavigationIssues      NavigationIssues
	NotificationIssues    NotificationIssues
	PlanningStats         PlanningStats
	Purger                *purge.Purger
	store                 *postgresadapter.Store
}

// Provide builds issue's adapters for the other modules.
func Provide(pool *pgxpool.Pool) Provided {
	store := postgresadapter.New(pool)
	return Provided{store: store, AssetParents: store, Purger: store.Purger(), IssueCascade: store, ListSettings: app.ListSettings{},
		WorkspaceListSettings: app.WorkspaceListSettings{}, IssueRefs: app.NewIssueRefs(store), NavigationIssues: app.NewNavigationIssues(store),
		NotificationIssues: notificationIssues{store}, PlanningStats: store}
}

// ProjectPorts are what the module asks of a project (M4 design 6.5): its
// gate, its numbers, its states', labels' and members' catalogs, for its
// writes; a workspace's projects' identifiers, for a read by identifier;
// ordinary and historical memberships, and complete list state and label
// catalogs; and which projects have their intake turned on, for the
// pending counts (M7 P2b spec 2.6).
// project.Provide's Projects, Members, Catalogs, Directory and IssueNumbers
// are them, converted (bootstrap/issue_ports.go).
type ProjectPorts interface {
	app.AssetProjectReader
	app.RetentionProjects
	app.ProjectGate
	app.DraftProjects
	app.Sequences
	app.StateCatalog
	app.LabelCatalog
	app.ProjectMembers
	app.ProjectIdentifiers
	app.VisibleProjects
	app.ListStateCatalog
	app.ListLabelCatalog
	app.IntakeProjects
}

// PlanningPorts are what the module asks of planning (M6 P3a spec R1,
// R9, P3b spec R2): the facts of the cycle and modules a work item's write
// names, under the project's lock it holds; the cycles and modules that
// keep the project's work items from automatic archival; and the names of
// the listed projects' cycles and modules, in the list's snapshot, which a
// list ordered by them keys its work items by. planning.Provide's
// IssueTargets and IssueDirectory are them, converted (bootstrap/issue_ports.go).
type PlanningPorts interface {
	app.PlanningTargets
	app.OpenPlanning
	app.PlanningDirectory
}

// PlanningFacts, PlanningTarget and PlanningName are the values
// PlanningPorts hand over: bootstrap converts planning's into them.
type (
	PlanningFacts  = app.PlanningFacts
	PlanningTarget = app.PlanningTarget
	PlanningName   = app.PlanningName
)

// LockedProject, StateRef and its StateGroup, LabelRef and
// ProjectIdentifier are the values ProjectPorts hand over: bootstrap
// converts project's into them (M4 design 6.5).
type (
	VisibleProject    = app.VisibleProject
	MemberVisibility  = app.MemberVisibility
	LockedProject     = app.LockedProject
	StateRef          = app.StateRef
	StateGroup        = domain.StateGroup
	LabelRef          = app.LabelRef
	ProjectIdentifier = app.ProjectIdentifier
)

// Deps are what bootstrap gives the module (M4 design 6.6, step 6).
type Deps struct {
	AttachmentCounter  app.AttachmentCounter
	AttachmentCatalog  app.AttachmentCountCatalog
	ContentBindings    app.ContentBinding
	AttachmentReader   app.AttachmentReader
	DraftAssetTransfer app.DraftAssetTransfer
	DraftAssets        app.DraftAssets
	// LinkCrawler is the platform's link-preview crawler, adapted
	// (bootstrap/link_previews.go).
	LinkCrawler app.LinkCrawler
	Events      shared.EventPublisher
	// BatchEvents publishes the events of one write at once: each
	// project's round of the automatic archival's (M7 P1b spec R12), a
	// cycle transfer's, one issue.updated for each work item it moves (M8 P2a
	// spec 2.7, R6), and a creation of relations', one
	// issue.relation_added for each relation (M8 P2a spec 2.9). The app's
	// dispatcher, which Events also is.
	BatchEvents shared.EventBatchPublisher
	// Ports are Provide's.
	Ports Provided
	// Tx are the transactions of the module's writes, each of which waits
	// for a lock at most database.lock_timeout (bootstrap/transactions.go).
	Tx shared.TxManager
	// JobTx retains PostgreSQL errors for River retries, with the same lock timeout.
	JobTx                shared.TxManager
	ArchivePolicies      app.ArchivePolicies
	AutoArchiveInterval  time.Duration
	TrimVersionsInterval time.Duration
	// Deletions run the module's deletion job, as every module's.
	Deletions *rowdeletion.Runner
	// ReadTx supplies independent, read-only repeatable-read transactions for
	// issue details and lists. The first target read, authorization, directories
	// and list queries must all use its context; never call such a list from
	// an existing write transaction, which WithinTx would join unchanged.
	ReadTx shared.TxManager
	// WriteGate is the write gate of each project (bootstrap/gate.go).
	WriteGate  app.WriteGate
	Clock      app.Clock
	Authorizer shared.Authorizer
	// Projects are project's ports, converted (bootstrap/issue_ports.go).
	Projects ProjectPorts
	// Planning is planning's IssueTargets and IssueDirectory, converted
	// (bootstrap/issue_ports.go).
	Planning PlanningPorts
	// Workspaces is workspace's WorkspaceDirectory, converted
	// (bootstrap/workspace_ports.go).
	Workspaces interface {
		app.WorkspaceDirectory
		app.WorkspaceSharer
	}
	Members app.WorkspaceMemberDirectory
	// Profiles is identity's PublicProfiles, converted (bootstrap/issue_ports.go).
	Profiles app.PublicProfiles
	// Logger logs the drafts answered without a field they hold.
	Logger *slog.Logger
}

// Module is the wired issue module.
type Module struct {
	native               app.NativeCommands
	work                 workItems
	logger               *slog.Logger
	assets               *app.AssetAccess
	deleteRows           *rowdeletion.Worker[riveradapter.DeleteRowsArgs]
	uc                   httpadapter.UseCases
	trimVersions         *app.TrimVersions
	trimVersionsInterval time.Duration
	autoArchive          *app.AutoArchive
	crawlLink            *app.CrawlLink
	autoArchiveInterval  time.Duration
	planningTransfer     *app.CycleTransfers
	webhookRenderer      httpadapter.WebhookRenderer
}

// New wires the module's use cases and its HTTP side from d; nothing is
// registered or injected after it (M4 design 6.6).
func New(d Deps) *Module {
	store := d.Ports.store
	d.Events = app.NativeEvents{Publisher: d.Events}
	d.BatchEvents = app.NativeBatchEvents{Publisher: d.BatchEvents}
	visible := app.ScopedProjects{VisibleProjects: d.Projects}
	locks := app.NewLocks(d.Projects, store, d.Authorizer, d.WriteGate, d.Tx)
	answers := app.NewAnswers(store, d.AttachmentCounter, d.Clock)
	draftLocks := app.NewDraftLocks(locks, d.Workspaces, d.Projects, store)
	assetAccess := app.NewAssetAccess(app.AssetAccessDeps{Locks: locks, Drafts: draftLocks, Comments: store, Projects: d.Projects})
	attachments := app.ListAttachmentsDeps{Access: assetAccess, Rows: d.AttachmentReader, ReadTx: d.ReadTx}
	sanitizer := content.NewSanitizer()
	listing := app.NewListing(app.ListingDeps{Answers: answers, AttachmentCatalog: d.AttachmentCatalog, Rows: store, States: d.Projects,
		Labels: d.Projects, Assignees: store, Profiles: d.Profiles, Planning: d.Planning})
	archive := app.ArchiveIssueDeps{Events: d.Events, Locks: locks, Answers: answers, Issues: store, States: d.Projects, Clock: d.Clock}
	subscriptions := app.SubscriptionDeps{Locks: locks, Subscriptions: store, Clock: d.Clock}
	creation := app.NewIssueCreation(app.IssueCreationDeps{Events: d.Events,
		Issues: store, Sequences: d.Projects, States: d.Projects, Labels: d.Projects, Members: d.Projects, Planning: d.Planning,
		Profiles: d.Profiles, Clock: d.Clock, Sanitizer: sanitizer, Attachments: d.AttachmentCounter, ContentBindings: d.ContentBindings,
	})
	update := app.NewIssueUpdate(app.IssueUpdateDeps{Events: d.Events,
		Answers: answers, Issues: store, States: d.Projects, Labels: d.Projects, Members: d.Projects, Planning: d.Planning, Profiles: d.Profiles, Sanitizer: sanitizer, ContentBindings: d.ContentBindings,
	})
	relations := app.NewRelationDeletions(store, d.Projects)
	removal := app.NewIssueRemoval(app.IssueRemovalDeps{Events: d.Events, Issues: store, Rows: store.IssueDeletion(relations)})
	work := workItems{
		queries: issueQueries{
			brief: app.IssueBrief{Authorizer: d.Authorizer, Projects: visible, States: d.Projects, Rows: store},
			search: app.NewSearchIssues(app.SearchIssuesDeps{ReadTx: d.ReadTx, Authorizer: d.Authorizer, Workspaces: d.Workspaces,
				Projects: visible, Identifiers: d.Projects, Issues: store, Locks: locks, Answers: answers, Rows: store}),
			member: app.NewListMemberIssues(app.ListMemberIssuesDeps{ReadTx: d.ReadTx, Authorizer: d.Authorizer, Workspaces: d.Workspaces,
				Members: d.Members, Projects: visible, Listing: listing}),
			workspace: app.NewListWorkspaceIssues(app.ListWorkspaceIssuesDeps{ReadTx: d.ReadTx, Authorizer: d.Authorizer, Workspaces: d.Workspaces, Projects: visible, Listing: listing}),
			project:   app.NewListIssues(app.ListIssuesDeps{ReadTx: d.ReadTx, Locks: locks, Listing: listing}),
		},
		latest:   app.NewLatestIssueComments(locks, store, d.ReadTx),
		profiles: d.Profiles,
		states:   d.Projects,
		read: app.NewGetIssueByIdentifier(app.GetIssueByIdentifierDeps{
			Locks: locks, Answers: answers, Workspaces: d.Workspaces, Projects: d.Projects, Issues: store, ReadTx: d.ReadTx,
		}),
		patch: app.NewUpdateIssue(app.UpdateIssueDeps{Locks: locks, Update: update, Clock: d.Clock}),
		comment: app.NewCreateIssueComment(app.CreateIssueCommentDeps{ContentBindings: d.ContentBindings, Events: d.Events, Locks: locks,
			Comments: store, Members: d.Projects, Sanitizer: sanitizer, Clock: d.Clock}),
	}
	native := app.NativeCommands{ReadTx: d.ReadTx, Rows: store,
		ListDrafts:  app.NewListDrafts(app.ListDraftsDeps{ReadTx: d.ReadTx, Locks: draftLocks, Workspaces: d.Workspaces, Projects: d.Projects, Drafts: store}),
		DeleteDraft: app.NewDeleteDraft(app.DeleteDraftDeps{Locks: draftLocks, Drafts: store, Assets: d.DraftAssets, Clock: d.Clock}),
		UpdateDraft: app.NewUpdateDraft(app.UpdateDraftDeps{Locks: draftLocks, Drafts: store, Sanitizer: sanitizer, Transfer: d.DraftAssetTransfer}),
		CreateDraft: app.NewCreateDraft(app.CreateDraftDeps{Locks: draftLocks, Workspaces: d.Workspaces, Drafts: store, Clock: d.Clock, Sanitizer: sanitizer, Transfer: d.DraftAssetTransfer}),
		PublishDraft: app.NewPublishDraft(app.PublishDraftDeps{Locks: draftLocks, Decoder: httpadapter.IssueCreatePayloadDecoder{},
			Creation: creation, Drafts: store, Transfer: d.DraftAssetTransfer}),
		TriageIntakeIssue: app.NewTriageIntakeIssue(app.TriageIntakeIssueDeps{Events: d.Events, Locks: locks, Answers: answers, Update: update,
			Intake: store, Issues: store, States: d.Projects, Clock: d.Clock}),
		DeleteIntakeIssue:  app.NewDeleteIntakeIssue(app.DeleteIntakeIssueDeps{Locks: locks, Delete: removal, Intake: store, Clock: d.Clock}),
		UpdateIntakeIssue:  app.NewUpdateIntakeIssue(app.UpdateIntakeIssueDeps{Locks: locks, Update: update, Clock: d.Clock}),
		SubmitIntakeIssue:  app.NewSubmitIntakeIssue(app.SubmitIntakeIssueDeps{Locks: locks, Answers: answers, Creation: creation, Intake: store, Issues: store}),
		CreateIssue:        app.NewCreateIssue(app.CreateIssueDeps{Locks: locks, Creation: creation}),
		UpdateIssue:        work.patch,
		CreateIssueComment: work.comment,
		UpdateIssueComment: app.NewUpdateIssueComment(app.UpdateIssueCommentDeps{ContentBindings: d.ContentBindings, Events: d.Events, Locks: locks,
			Comments: store, Members: d.Projects, Sanitizer: sanitizer, Clock: d.Clock}),
		DeleteIssueComment:    app.NewDeleteIssueComment(app.DeleteIssueCommentDeps{Events: d.Events, Locks: locks, Comments: store, Clock: d.Clock}),
		SubscribeIssue:        app.NewSubscribeIssue(subscriptions),
		UnsubscribeIssue:      app.NewUnsubscribeIssue(subscriptions),
		AddCommentReaction:    app.NewAddCommentReaction(app.AddCommentReactionDeps{Events: d.Events, Locks: locks, Comments: store, Reactions: store, Clock: d.Clock}),
		RemoveCommentReaction: app.NewRemoveCommentReaction(app.RemoveCommentReactionDeps{Events: d.Events, Locks: locks, Comments: store, Reactions: store, Clock: d.Clock}),
		AddIssueReaction:      app.NewAddIssueReaction(app.AddIssueReactionDeps{Events: d.Events, Locks: locks, Reactions: store, Clock: d.Clock}),
		RemoveIssueReaction:   app.NewRemoveIssueReaction(app.RemoveIssueReactionDeps{Events: d.Events, Locks: locks, Reactions: store, Clock: d.Clock}),
		CreateIssueLink:       app.NewCreateIssueLink(app.CreateIssueLinkDeps{Locks: locks, Links: store, Clock: d.Clock, Events: d.Events}),
		UpdateIssueLink:       app.NewUpdateIssueLink(app.UpdateIssueLinkDeps{Locks: locks, Links: store, Clock: d.Clock, Events: d.Events}),
		DeleteIssueLink:       app.NewDeleteIssueLink(app.DeleteIssueLinkDeps{Locks: locks, Links: store, Clock: d.Clock, Events: d.Events}),
		AddSubIssues:          app.NewAddSubIssues(app.AddSubIssuesDeps{Events: d.Events, Locks: locks, Answers: answers, Issues: store, Clock: d.Clock}),
		CreateIssueRelations: app.NewCreateIssueRelations(app.CreateIssueRelationsDeps{Events: d.BatchEvents,
			Locks: locks, Answers: answers, Relations: store, Clock: d.Clock,
		}),
		DeleteIssueRelation: app.NewDeleteIssueRelation(app.DeleteIssueRelationDeps{Events: d.Events,
			Locks: locks, Relations: store, Clock: d.Clock,
		}),
		ArchiveIssue:   app.NewArchiveIssue(archive),
		UnarchiveIssue: app.NewUnarchiveIssue(archive),
		DeleteIssue:    app.NewDeleteIssue(app.DeleteIssueDeps{Locks: locks, Delete: removal, Clock: d.Clock}),
	}
	return &Module{logger: d.Logger, work: work, native: native,
		assets: assetAccess,
		deleteRows: &rowdeletion.Worker[riveradapter.DeleteRowsArgs]{Runner: d.Deletions, Steps: rowdeletion.Steps{
			rowdeletion.ProjectScope: store.ProjectDeletion(relations), riveradapter.WorkspaceDraftsScope: store.WorkspaceDraftDeletion()}},
		trimVersions:         app.NewTrimVersions(app.TrimVersionsDeps{Projects: d.Projects, Gate: d.Projects, Rows: store, Tx: d.JobTx}),
		trimVersionsInterval: d.TrimVersionsInterval,
		crawlLink:            app.NewCrawlLink(app.CrawlLinkDeps{Crawler: d.LinkCrawler, Links: store}),
		autoArchive: app.NewAutoArchive(app.AutoArchiveDeps{Policies: d.ArchivePolicies, Projects: d.Projects, States: d.Projects,
			Planning: d.Planning, Issues: store, Tx: d.JobTx, Clock: d.Clock, Events: d.BatchEvents}),
		autoArchiveInterval: d.AutoArchiveInterval,
		planningTransfer:    app.NewCycleTransfers(store, d.BatchEvents),
		webhookRenderer: httpadapter.NewWebhookRenderer(app.NewWebhookRender(app.WebhookRenderDeps{Rows: store, Issues: store, Comments: store,
			Attachments: d.AttachmentCounter, Auth: d.Authorizer, Clock: d.Clock})),
		uc: httpadapter.UseCases{
			ListIssueAttachments:    app.NewListIssueAttachments(attachments),
			ListCommentAttachments:  app.NewListCommentAttachments(attachments),
			ListDraftAttachments:    app.NewListDraftAttachments(attachments),
			SearchIssues:            work.queries.search,
			PublishDraft:            native.PublishDraft,
			ListDrafts:              native.ListDrafts,
			GetDraft:                app.NewGetDraft(app.GetDraftDeps{ReadTx: d.ReadTx, Locks: draftLocks}),
			CreateDraft:             native.CreateDraft,
			UpdateDraft:             native.UpdateDraft,
			DeleteDraft:             native.DeleteDraft,
			UpdateIssueLink:         native.UpdateIssueLink,
			DeleteIssueLink:         native.DeleteIssueLink,
			CreateIssueLink:         native.CreateIssueLink,
			ListIssueLinks:          app.NewListIssueLinks(app.ListIssueLinksDeps{Locks: locks, Links: store, ReadTx: d.ReadTx}),
			ListMemberIssues:        work.queries.member,
			ListWorkspaceIssues:     work.queries.workspace,
			ListIssues:              work.queries.project,
			ListIssueActivities:     app.NewListIssueActivities(app.ListIssueActivitiesDeps{Locks: locks, Activities: store, Projects: visible, ReadTx: d.ReadTx}),
			ListDescriptionVersions: app.NewListDescriptionVersions(app.ListDescriptionVersionsDeps{Locks: locks, Versions: store, ReadTx: d.ReadTx}),
			GetDescriptionVersion:   app.NewGetDescriptionVersion(app.GetDescriptionVersionDeps{Locks: locks, Versions: store}),
			AddCommentReaction:      native.AddCommentReaction,
			RemoveCommentReaction:   native.RemoveCommentReaction,
			AddIssueReaction:        native.AddIssueReaction,
			RemoveIssueReaction:     native.RemoveIssueReaction,
			ListIssueReactions:      app.NewListIssueReactions(app.ListIssueReactionsDeps{Locks: locks, Reactions: store, ReadTx: d.ReadTx}),
			UpdateIssueComment:      native.UpdateIssueComment,
			DeleteIssueComment:      native.DeleteIssueComment,
			CreateIssueComment:      native.CreateIssueComment,
			ListIssueComments:       app.NewListIssueComments(app.ListIssueCommentsDeps{Locks: locks, Comments: store, ReadTx: d.ReadTx}),
			CreateIssue:             native.CreateIssue,
			SubmitIntakeIssue:       native.SubmitIntakeIssue,
			TriageIntakeIssue:       native.TriageIntakeIssue,
			ListIntakeIssues:        app.NewListIntakeIssues(app.ListIntakeIssuesDeps{ReadTx: d.ReadTx, Locks: locks, Answers: answers, Rows: store, Refs: app.NewIssueRefs(store), Clock: d.Clock}),
			CountIntakeIssues: app.NewCountIntakeIssues(app.CountIntakeIssuesDeps{ReadTx: d.ReadTx, Locks: locks, Workspaces: d.Workspaces,
				Projects: visible, Intakes: d.Projects, Counts: store, Clock: d.Clock}),
			UpdateIntakeIssue:    native.UpdateIntakeIssue,
			DeleteIntakeIssue:    native.DeleteIntakeIssue,
			GetIssue:             app.NewGetIssue(locks, answers, d.ReadTx),
			GetIssueByIdentifier: work.read,
			UpdateIssue:          native.UpdateIssue,
			DeleteIssue:          native.DeleteIssue,
			ArchiveIssue:         native.ArchiveIssue,
			UnarchiveIssue:       native.UnarchiveIssue,
			SubscribeIssue:       native.SubscribeIssue,
			UnsubscribeIssue:     native.UnsubscribeIssue,
			ListSubIssues:        app.NewListSubIssues(locks, answers, store, d.ReadTx),
			AddSubIssues:         native.AddSubIssues,
			ListIssueRelations:   app.NewListIssueRelations(app.ListIssueRelationsDeps{Locks: locks, Answers: answers, Relations: store, Projects: visible, ReadTx: d.ReadTx}),
			CreateIssueRelations: native.CreateIssueRelations,
			DeleteIssueRelation:  native.DeleteIssueRelation,
		}}
}

// Register mounts the module's API on router behind api's middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc, m.logger)
}

// PlanningTransfer is the module's transfer for planning, which publishes
// to Deps.BatchEvents: New builds it, not Provide, which comes before the
// dispatcher (M8 P2a spec R2); bootstrap converts it into planning's
// IssueTransfer.
func (m *Module) PlanningTransfer() PlanningTransfer {
	return m.planningTransfer
}

// WebhookRenderer renders a work item and a comment for a webhook's
// delivery as reader reads them, without a credential, in the transaction
// ctx carries, which the caller gives (M8 P2c spec 2.9, R6): issue's render
// port, which bootstrap dispatches to by the resource's kind.
type WebhookRenderer interface {
	RenderIssue(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error)
	RenderComment(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error)
}

// WebhookRenderer is the module's render port: New builds it, over the
// Authorizer, which Provide comes before (as PlanningTransfer).
func (m *Module) WebhookRenderer() WebhookRenderer {
	return m.webhookRenderer
}

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}
