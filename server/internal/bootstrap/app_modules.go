package bootstrap

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/apidoc"
	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// modules are the app's modules, but access, which has nothing of its own to
// run (share).
type modules struct {
	identity     *identity.Module
	instance     *instance.Module
	workspace    *workspace.Module
	project      *project.Module
	issue        *issue.Module
	planning     *planning.Module
	asset        *asset.Module
	notification *notification.Module
	navigation   *navigation.Module
	webhook      *webhook.Module
	audit        *audit.Module
}

// modules is the second of the two steps (M3 design 6.6): each module's New.
// A module whose use cases another one takes comes before it, as its
// constructor's argument. Those that a test builds with a port of its own have
// their Deps apart (issueDeps and the like), so that the test changes that
// port alone.
func (c composition) modules() (modules, error) {
	issues := issue.New(c.issueDeps())
	plans := planning.New(c.planningDeps(issues))
	projects := project.New(c.projectDeps())
	workspaces := workspace.New(c.workspaceDeps())
	accounts, err := c.identityModule(workspaces)
	if err != nil {
		return modules{}, err
	}
	files, err := c.assetModule(workspaces, projects, issues)
	if err != nil {
		return modules{}, err
	}
	server, err := c.instanceModule()
	if err != nil {
		return modules{}, err
	}
	return modules{accounts, server, workspaces, projects, issues, plans, files,
		notification.New(c.notificationDeps()), navigation.New(c.navigationDeps()), c.webhookModule(issues, plans, projects), c.auditModule()}, nil
}

// served is what a module gives the app to serve: its routes, its jobs, and
// those of its operations that need no token.
type served struct {
	register func(*httpserver.Router, *httpserver.API)
	jobs     []jobs.Job
	public   []string
}

// served lists what each module gives. The rows are unkeyed: a module without
// jobs, or without a public operation, says so.
func (m modules) served() []served {
	return []served{
		{m.identity.Register, m.identity.Jobs(), m.identity.PublicOperations()},
		{m.instance.Register, nil, m.instance.PublicOperations()},
		{m.workspace.Register, nil, m.workspace.PublicOperations()},
		{m.project.Register, nil, nil},
		{m.issue.Register, m.issue.Jobs(), nil},
		{m.planning.Register, m.planning.Jobs(), nil},
		{m.asset.Register, m.asset.Jobs(), nil},
		{m.notification.Register, m.notification.Jobs(), nil},
		{m.navigation.Register, m.navigation.Jobs(), nil},
		{m.webhook.Register, m.webhook.Jobs(), nil},
		{m.audit.Register, nil, nil},
	}
}

func (c composition) issueDeps() issue.Deps {
	attachments := asset.NewAttachmentReads(c.asset)
	attachmentReads := issueAttachments{reader: attachments, counter: attachments, catalog: attachments}
	return issue.Deps{
		Ports:                c.issue,
		Tx:                   c.tx.requests,
		ReadTx:               c.tx.snapshots,
		JobTx:                c.tx.jobs,
		Logger:               c.logger,
		Clock:                c.businessClock,
		Authorizer:           c.authorizer,
		WriteGate:            c.projectWrites,
		Events:               c.events,
		BatchEvents:          c.events,
		Workspaces:           workspaceIDs{directory: c.workspace.WorkspaceDirectory},
		Members:              c.workspace.WorkspaceMemberDirectory,
		Profiles:             issueProfiles{profiles: c.identity.PublicProfiles},
		Projects:             newIssueProjects(c.project),
		Planning:             issuePlanning{IssueTargets: planning.NewIssueTargets(c.planning, newPlanningProjects(c.project)), directory: c.planning.IssueDirectory},
		AttachmentReader:     attachmentReads,
		AttachmentCounter:    attachmentReads,
		AttachmentCatalog:    attachmentReads,
		ContentBindings:      issueContentBindings{bindings: asset.NewContentBindings(c.asset, c.businessClock)},
		DraftAssetTransfer:   issueDraftAssetTransfer{assets: asset.NewDraftAssetTransfer(c.asset, c.businessClock, c.events)},
		DraftAssets:          issueDraftAssets{assets: c.asset.DraftAssets},
		LinkCrawler:          c.previews,
		ArchivePolicies:      c.project.ArchivePolicies,
		AutoArchiveInterval:  c.cfg.Issue.AutoArchiveInterval,
		TrimVersionsInterval: c.cfg.Issue.TrimVersionsInterval,
		Deletions:            c.deletions,
	}
}

func (c composition) planningDeps(issues *issue.Module) planning.Deps {
	return planning.Deps{
		Ports:          c.planning,
		Tx:             c.tx.requests,
		ReadTx:         c.tx.snapshots,
		JobTx:          c.tx.jobs,
		Clock:          c.businessClock,
		Authorizer:     c.authorizer,
		WriteGate:      c.projectWrites,
		Events:         c.events,
		Projects:       newPlanningProjects(c.project),
		IssueStats:     planningIssues{stats: c.issue.PlanningStats},
		IssueTransfer:  planningTransfer{transfer: issues.PlanningTransfer()},
		ListSettings:   c.issue.ListSettings,
		LinkCrawls:     c.inserter,
		LinkCrawler:    c.previews,
		FreezeInterval: c.cfg.Planning.FreezeInterval,
		Deletions:      c.deletions,
	}
}

func (c composition) notificationDeps() notification.Deps {
	return notification.Deps{
		Ports:      c.notification,
		Tx:         c.tx.requests,
		ReadTx:     c.tx.snapshots,
		JobTx:      c.tx.jobs,
		Clock:      c.businessClock,
		RuntimeNow: time.Now,
		Logger:     c.logger,
		Authorizer: c.authorizer,
		Workspaces: workspaceIDs{directory: c.workspace.WorkspaceDirectory},
		Issues:     notificationIssues{c.issue.NotificationIssues},
		IssueRefs:  notificationIssueRefs{issues: c.issue.IssueRefs, projects: c.project.Projects},
		Projects:   notificationProjects{projects: c.project.Projects, states: c.project.NotificationStates},
		Readable:   c.readable,
		// The recheck of a notification's recipients, Authorize's rule for
		// many accounts at once (M7 P1b spec 2.7).
		Readers: notificationReaders{decider: access.NewDecider(access.DeciderDeps{
			WorkspaceRoles: c.workspace.WorkspaceRolesMany,
			ProjectAccess:  accessProjectsMany{projects: c.project.ProjectAccessMany},
		})},
		Deletions: c.deletions,
	}
}

func (c composition) navigationDeps() navigation.Deps {
	// A view's write enters no write gate (M7 P3b spec 2.4).
	return navigation.Deps{
		Ports:                 c.navigation,
		Tx:                    c.tx.requests,
		ReadTx:                c.tx.snapshots,
		Clock:                 c.businessClock,
		Authorizer:            c.authorizer,
		Workspaces:            workspaceIDs{directory: c.workspace.WorkspaceDirectory},
		Projects:              projectsAs[navigation.ProjectFacts]{projects: c.project.Projects, facts: navigationProjectFacts},
		ListSettings:          c.issue.ListSettings,
		WorkspaceListSettings: c.issue.WorkspaceListSettings,
		Readable:              c.readable,
		ProjectTargets:        navigationProjectTargets{targets: c.project.NavigationTargets},
		PlanningTargets:       navigationPlanningTargets{targets: c.planning.NavigationTargets},
		Issues:                navigationIssues{issues: c.issue.NavigationIssues},
		Deletions:             c.deletions,
	}
}

func (c composition) webhookModule(issues *issue.Module, plans *planning.Module, projects *project.Module) *webhook.Module {
	return webhook.New(webhook.Deps{
		Ports: c.webhook,
		// A webhook's write enters no write gate (M8 P2b spec R11). A delivery
		// rechecks and logs in JobTx and renders in ReadTx (M8 P2c spec R6, R10).
		Tx:         c.tx.requests,
		JobTx:      c.tx.patient,
		ReadTx:     c.tx.snapshots,
		Clock:      c.businessClock,
		Logger:     c.logger,
		Authorizer: c.authorizer,
		Workspaces: webhookWorkspaces{workspaceIDs{directory: c.workspace.WorkspaceDirectory}, c.workspace.WorkspaceLocks},
		Sealer:     webhookSealer{sealer: c.webhookSealer},
		Addresses:  webhookAddresses{client: c.webhookOutbound},
		Poster:     webhookPoster{client: c.webhookOutbound},
		// Its deliveries render through these modules' ports (M8 P2c spec §2.10).
		Renderer: webhookRenderer{issues: issues.WebhookRenderer(), plans: plans.WebhookRenderer(), projects: projects.WebhookRenderer()},
		// A test delivery's chain's drain is inserted in its write's
		// transaction (M8 P2d spec §2.8).
		Inserter:       c.inserter,
		RetryDelays:    c.cfg.Webhook.RetryDelays,
		DisableAfter:   c.cfg.Webhook.DisableAfter,
		RelinkInterval: c.cfg.Webhook.RelinkInterval,
		// A creation counts up to it under its workspace's lock (M8 P2c spec R23).
		MaxPerWorkspace: c.cfg.Webhook.MaxPerWorkspace,
		// At most the webhook queue's workers less one of a workspace's chains
		// are in flight, at least one (M8 P2d spec R5, re-106 I2 (a)).
		WorkspaceInFlight: max(1, c.cfg.Jobs.WebhookWorkers-1),
		Version:           buildinfo.Get().Version,
	})
}

func (c composition) projectDeps() project.Deps {
	return project.Deps{
		Ports:         c.project,
		Tx:            c.tx.requests,
		ReadTx:        c.tx.snapshots,
		Clock:         c.businessClock,
		Authorizer:    c.authorizer,
		Caller:        c.identity.CredentialLock,
		CallerCheck:   c.identity.CredentialCheck,
		Events:        c.events,
		Workspaces:    projectWorkspaces{directory: c.workspace.WorkspaceDirectory},
		Members:       c.workspace.WorkspaceMembers,
		Issues:        c.issue.IssueCascade,
		ListSettings:  c.issue.ListSettings,
		ImageGate:     outermostGate{gate: c.projectWrites},
		ImageBindings: projectImageBindings{bindings: c.imageBindings},
		Images:        projectImageReader{images: c.imageReader},
	}
}

func (c composition) workspaceDeps() workspace.Deps {
	return workspace.Deps{
		Ports:             c.workspace,
		Tx:                c.tx.requests,
		ReadTx:            c.tx.snapshots,
		Clock:             c.businessClock,
		Logger:            c.logger,
		Authorizer:        c.authorizer,
		CallerLock:        c.identity.CredentialLock,
		CallerAccountLock: workspaceCallerAccount{lock: c.identity.CredentialLock},
		CallerCheck:       c.identity.CredentialCheck,
		Events:            c.events,
		Accounts:          workspaceAccounts{accounts: c.identity.Accounts},
		Profiles:          workspaceProfiles{profiles: c.identity.PublicProfiles},
		InvitationMAC:     c.invitations,
		Projects:          project.NewCascade(c.project),
		ImageBindings:     workspaceImageBindings{bindings: c.imageBindings},
		Images:            workspaceImageReader{images: c.imageReader},
		MemberAvatars:     memberAvatarReader{images: c.imageReader},
		CreationEnabled:   c.cfg.Workspace.CreationEnabled,
	}
}

func (c composition) identityModule(workspaces *workspace.Module) (*identity.Module, error) {
	clients, err := identity.NewClients(c.cfg.MCP, c.pool, c.businessClock.Now)
	if err != nil {
		return nil, err
	}
	reviews, err := c.operationReviews()
	if err != nil {
		return nil, err
	}
	return identity.New(identity.Deps{
		Delegation:      identity.DelegationConfig{Issuer: c.cfg.MCP.PublicURL, Enabled: c.cfg.MCP.Enabled, Clients: clients, Targets: consentTargets{c}, Audit: c.audit, Reviews: reviews},
		Ports:           c.identity,
		Tx:              c.tx.requests,
		ReadTx:          c.tx.snapshots,
		Clock:           c.businessClock,
		Logger:          c.logger,
		Keys:            c.keys,
		SignupPolicy:    signupPolicy{enabled: c.cfg.Auth.SignupEnabled, invitations: workspaces.SignupInvitations()},
		Memberships:     workspaces.Deactivator(),
		ImageBindings:   profileImageBindings{bindings: c.imageBindings},
		Images:          profileImageReader{images: c.imageReader},
		AccessTokenTTL:  c.cfg.Auth.AccessTokenTTL,
		SessionTTL:      c.cfg.Auth.SessionTTL,
		RefreshDeadline: c.cfg.Auth.RefreshDeadline,
		// The periodic job that deletes the expired sessions (M2 design 3.15).
		SessionCleanupInterval: c.cfg.Auth.SessionCleanupInterval,
		Password:               passwordHashing(c.cfg.Auth.Password),
		RateLimits: identity.RateLimits{
			Limiter:      c.limiter,
			LoginIP:      bucket(c.limiter, "login_ip", c.cfg.RateLimit.LoginIP),
			LoginIPEmail: bucket(c.limiter, "login_ip_email", c.cfg.RateLimit.LoginIPEmail),
			RegisterIP:   bucket(c.limiter, "register_ip", c.cfg.RateLimit.RegisterIP),
			PasswordUser: bucket(c.limiter, "password_user", c.cfg.RateLimit.PasswordUser),
		},
	})
}

func (c composition) assetModule(workspaces *workspace.Module, projects *project.Module, issues *issue.Module) (*asset.Module, error) {
	return asset.New(asset.Deps{
		Ports:       c.asset,
		ReadTx:      c.tx.snapshots,
		JobTx:       c.tx.patient,
		Events:      c.events,
		CallerCheck: c.identity.CredentialCheck,
		Logger:      c.logger,
		Files: asset.Files{
			TransferConfig:   c.cfg.Files.TransferConfig,
			UploadTTL:        c.cfg.Files.UploadTTL,
			OperationTimeout: c.cfg.Files.OperationTimeout,
			CleanupInterval:  c.cfg.Files.CleanupInterval,
			CleanupBatch:     c.cfg.Files.CleanupBatch,
			CleanupBudget:    c.cfg.Files.CleanupBudget,
		},
		PurgeAfter: c.cfg.Cleanup.PurgeAfter,
		Transfers: asset.TransferLimiters{
			Upload: bucket(c.limiter, "file_upload", c.cfg.Files.UploadRate),
			Read:   bucket(c.limiter, "file_read", c.cfg.Files.ReadRate),
		},
		RuntimeNow:   c.storage.runtimeNow,
		Transfer:     c.storage.transfer,
		Sealing:      c.storage.sealing,
		Objects:      c.storage.store,
		Inventory:    c.storage.store,
		Temporary:    c.storage.store,
		UploadSigner: c.storage.store,
		ReadSigner:   c.storage.store,
		Parents:      assetParentReader{workspaces: c.workspace.AssetParents, projects: c.project.AssetParents, issues: c.issue.AssetParents},
		Access: asset.AccessDeps{
			Hosts:           assetHostAccess{workspaces: workspaces.AssetAccess(), projects: projects.AssetAccess(), issues: issues.AssetAccess()},
			Workspaces:      assetWorkspaceLocks{parents: c.workspace.AssetParents},
			Projects:        assetProjectLocks{projects: c.project.Projects},
			Drafts:          assetDraftLocks{parents: c.issue.AssetParents},
			Caller:          c.identity.CredentialLock,
			Gate:            outermostGate{gate: c.projectWrites},
			Tx:              c.tx.requests,
			CredentialClock: c.businessClock,
			Clock:           c.businessClock,
		},
	})
}

// auditModule is the call log, which stamps each call with the business
// clock's moment and writes it on a goroutine of its own, apart from any
// business transaction (M8 P3a spec §2.7, R5).
func (c composition) auditModule() *audit.Module {
	return audit.New(audit.Deps{Retention: c.cfg.Audit.Retention, Ports: c.audit, Clock: c.businessClock, Logger: c.logger})
}

// instanceModule hands the module the API document that platform/apidoc
// embeds (M8 P3b spec R6).
func (c composition) instanceModule() (*instance.Module, error) {
	return instance.New(instance.Deps{
		SignupEnabled:            c.cfg.Auth.SignupEnabled,
		WorkspaceCreationEnabled: c.cfg.Workspace.CreationEnabled,
		FileSizeLimit:            c.cfg.Files.SizeLimit,
		SourceURL:                c.cfg.Instance.SourceURL,
		Clock:                    c.businessClock,
		APIDocument:              apidoc.OpenAPI(),
	})
}
