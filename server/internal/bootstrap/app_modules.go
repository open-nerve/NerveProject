package bootstrap

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	assetapp "github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
)

// modules is the second of the two steps (M3 design 6.6): each module's New,
// with every port it needs, after every Provide (provide). Five of the
// modules take another's use cases, which orders them: planning takes
// issue's transfer, webhook the render ports of issue, planning and
// project, workspace project's cascade, identity workspace's signup
// invitations and deactivator, and asset the AssetAccess of issue, project
// and workspace. The first failure stops the step; nothing after it is
// built.
func (w *wiring) modules() error {
	w.issues = w.issueModule()
	// planning after issue: its transfers take issue's (M8 P2a spec R2).
	w.plans = w.planningModule()
	w.notes = w.notificationModule()
	w.views = w.navigationModule()
	// project before workspace: workspace's writes take its cascade.
	w.proj = w.projectModule()
	// webhook after issue, planning and project: its deliveries render
	// through their render ports (M8 P2c spec §2.10).
	w.hooks = w.webhookModule()
	// workspace before identity: identity's signup and deactivation take
	// workspace's invitations and deactivator.
	w.ws = w.workspaceModule()
	var err error
	if w.ident, err = w.identityModule(); err != nil {
		return err
	}
	// asset after issue, project and workspace: it takes their AssetAccess.
	if w.files, err = w.assetModule(); err != nil {
		return err
	}
	w.calls = w.auditModule()
	return nil
}

func (w *wiring) issueModule() *issue.Module {
	attachmentReads := asset.NewAttachmentReads(w.assetPorts)
	issueAttachmentReads := issueAttachments{reader: attachmentReads, counter: attachmentReads, catalog: attachmentReads}
	return issue.New(issue.Deps{
		AttachmentReader: issueAttachmentReads, AttachmentCounter: issueAttachmentReads, AttachmentCatalog: issueAttachmentReads,
		ContentBindings:    issueContentBindings{bindings: asset.NewContentBindings(w.assetPorts, w.businessClock)},
		DraftAssetTransfer: issueDraftAssetTransfer{assets: asset.NewDraftAssetTransfer(w.assetPorts, w.businessClock, w.events)},
		DraftAssets:        issueDraftAssets{assets: w.assetPorts.DraftAssets},
		LinkCrawler:        w.previews, Events: w.events, BatchEvents: w.events,
		Pool: w.pool, Tx: w.tx.requests, JobTx: w.tx.jobs, ArchivePolicies: w.projectPorts.ArchivePolicies, AutoArchiveInterval: w.cfg.Issue.AutoArchiveInterval, TrimVersionsInterval: w.cfg.Issue.TrimVersionsInterval,
		DeleteBatch: w.cfg.Issue.DeleteBatch, DeleteBudget: w.cfg.Issue.DeleteBudget, RuntimeNow: time.Now,
		ReadTx:    w.tx.snapshots,
		WriteGate: w.projectWrites, Clock: w.businessClock, Authorizer: w.authorizer,
		Projects:   issueProjects{projects: w.projectPorts.IssueProjects},
		Planning:   issuePlanning{targets: w.planningPorts.IssueTargets, directory: w.planningPorts.IssueDirectory},
		Workspaces: issueWorkspaces{directory: w.workspacePorts.WorkspaceDirectory},
		Members:    issueMembers{members: w.workspacePorts.WorkspaceMemberDirectory},
		Profiles:   issueProfiles{profiles: w.identityPorts.PublicProfiles},
		Logger:     w.logger,
	})
}

// planningModule takes issue's transfer (w.issues).
func (w *wiring) planningModule() *planning.Module {
	return planning.New(planning.Deps{
		Pool: w.pool, Tx: w.tx.requests, ReadTx: w.tx.snapshots, JobTx: w.tx.jobs, RuntimeNow: time.Now,
		DeleteBatch: w.cfg.Planning.DeleteBatch, DeleteBudget: w.cfg.Planning.DeleteBudget, FreezeInterval: w.cfg.Planning.FreezeInterval,
		WriteGate: w.projectWrites, Clock: w.businessClock, Authorizer: w.authorizer, Events: w.events,
		Projects:      planningProjects{projects: w.projectPorts.PlanningProjects},
		IssueStats:    planningIssues{stats: w.issuePorts.PlanningStats},
		IssueTransfer: planningTransfer{transfer: w.issues.PlanningTransfer()},
		ListSettings:  w.issuePorts.ListSettings,
		LinkCrawls:    w.inserter, LinkCrawler: w.previews,
	})
}

func (w *wiring) notificationModule() *notification.Module {
	return notification.New(notification.Deps{
		Pool: w.pool, Issues: notificationIssues{issues: w.issuePorts.NotificationIssues}, JobTx: w.tx.jobs, RuntimeNow: time.Now, Logger: w.logger,
		Projects: notificationProjects{names: w.projectPorts.NotificationNames}, Readers: notificationReaders{decider: w.decider},
		DeleteBatch: w.cfg.Notification.DeleteBatch, DeleteBudget: w.cfg.Notification.DeleteBudget,
		Workspaces: notificationWorkspaces{directory: w.workspacePorts.WorkspaceDirectory}, Authorizer: w.authorizer,
		Readable:  notificationReadable{readable: w.readable},
		IssueRefs: notificationIssueRefs{issues: w.issuePorts.IssueRefs, projects: w.projectPorts.NotificationIdentifiers},
		Clock:     w.businessClock, ReadTx: w.tx.snapshots, Tx: w.tx.requests,
	})
}

func (w *wiring) navigationModule() *navigation.Module {
	// A view's write enters no write gate (M7 P3b spec 2.4).
	return navigation.New(navigation.Deps{Pool: w.pool, Tx: w.tx.requests, ReadTx: w.tx.snapshots, JobTx: w.tx.jobs, RuntimeNow: time.Now,
		DeleteBatch: w.cfg.Navigation.DeleteBatch, DeleteBudget: w.cfg.Navigation.DeleteBudget, Clock: w.businessClock, Authorizer: w.authorizer,
		Projects: navigationProjects{projects: w.projectPorts.NavigationProjects}, Workspaces: navigationWorkspaces{directory: w.workspacePorts.WorkspaceDirectory},
		ListSettings: w.issuePorts.ListSettings, WorkspaceListSettings: w.issuePorts.WorkspaceListSettings,
		Readable: navigationReadable{readable: w.readable}, ProjectTargets: navigationProjectTargets{targets: w.projectPorts.NavigationTargets},
		PlanningTargets: navigationPlanningTargets{targets: w.planningPorts.NavigationTargets},
		Issues:          navigationIssues{issues: w.issuePorts.NavigationIssues}})
}

// webhookModule takes the render ports of issue, planning and project
// (w.issues, w.plans, w.proj).
func (w *wiring) webhookModule() *webhook.Module {
	// A webhook's write enters no write gate (M8 P2b spec R11). A delivery rechecks and logs in JobTx and renders in ReadTx
	// (M8 P2c spec R6, R10); at most the webhook queue's workers less one of a workspace's chains are in flight, at least
	// one (M8 P2d spec R5, re-106 I2 (a)). A test delivery's chain's drain is inserted in its write's transaction (M8 P2d
	// spec §2.8); a creation locks its workspace FOR NO KEY UPDATE and counts to webhook.max_per_workspace (M8 P2c spec
	// R23). webhook.relink runs every webhook.relink_interval (M8 P2d spec §2.6).
	return webhook.New(webhook.Deps{Ports: w.webhookPorts, Tx: w.tx.requests, JobTx: w.tx.patient, ReadTx: w.tx.snapshots, Clock: w.businessClock, Authorizer: w.authorizer,
		Workspaces: webhookWorkspaces{directory: w.workspacePorts.WorkspaceDirectory, locks: w.workspacePorts.WorkspaceLocks},
		Sealer:     webhookSealer{sealer: w.webhookSealer}, Addresses: webhookAddresses{client: w.webhookOutbound},
		Renderer: webhookRenderer{issues: w.issues.WebhookRenderer(), plans: w.plans.WebhookRenderer(), projects: w.proj.WebhookRenderer()},
		Poster:   webhookPoster{client: w.webhookOutbound}, RetryDelays: w.cfg.Webhook.RetryDelays,
		DisableAfter: w.cfg.Webhook.DisableAfter, WorkspaceInFlight: max(1, w.cfg.Jobs.WebhookWorkers-1), Version: buildinfo.Get().Version,
		Inserter: w.inserter, MaxPerWorkspace: w.cfg.Webhook.MaxPerWorkspace, RelinkInterval: w.cfg.Webhook.RelinkInterval, Logger: w.logger})
}

func (w *wiring) projectModule() *project.Module {
	return project.New(project.Deps{
		Caller: w.identityPorts.CredentialLock, CallerCheck: w.identityPorts.CredentialCheck, ImageGate: projectImageGate{gate: w.projectWrites},
		ImageBindings: projectImageBindings{bindings: w.imageBindings}, Images: projectImageReader{images: w.imageReader},
		Events: w.events,
		Pool:   w.pool, Tx: w.tx.requests, ReadTx: w.tx.snapshots, Clock: w.businessClock, Authorizer: w.authorizer,
		Workspaces:   projectWorkspaces{directory: w.workspacePorts.WorkspaceDirectory},
		Members:      w.workspacePorts.WorkspaceMembers,
		Issues:       w.issuePorts.IssueCascade,
		ListSettings: w.issuePorts.ListSettings,
	})
}

// workspaceModule takes project's cascade (w.proj).
func (w *wiring) workspaceModule() *workspace.Module {
	return workspace.New(workspace.Deps{
		ImageBindings: workspaceImageBindings{bindings: w.imageBindings}, Images: workspaceImageReader{images: w.imageReader}, MemberAvatars: memberAvatarReader{images: w.imageReader},
		Events: w.events,
		Pool:   w.pool, Tx: w.tx.requests, ReadTx: w.tx.snapshots, Clock: w.businessClock, Logger: w.logger, Authorizer: w.authorizer,
		Accounts:        workspaceAccounts{accounts: w.identityPorts.Accounts},
		Profiles:        workspaceProfiles{profiles: w.identityPorts.PublicProfiles},
		InvitationMAC:   w.invitations,
		CallerLock:      w.identityPorts.CredentialLock,
		CallerCheck:     w.identityPorts.CredentialCheck,
		Projects:        w.proj.Cascade(),
		CreationEnabled: w.cfg.Workspace.CreationEnabled,
	})
}

// identityModule takes workspace's signup invitations and deactivator (w.ws).
func (w *wiring) identityModule() (*identity.Module, error) {
	return identity.New(identity.Deps{
		ImageBindings:   profileImageBindings{bindings: w.imageBindings},
		Images:          profileImageReader{images: w.imageReader},
		Pool:            w.pool,
		Tx:              w.tx.requests,
		ReadTx:          w.tx.snapshots,
		Clock:           w.businessClock,
		Logger:          w.logger,
		SignupPolicy:    signupPolicy{enabled: w.cfg.Auth.SignupEnabled, invitations: w.ws.SignupInvitations()},
		Memberships:     w.ws.Deactivator(),
		Keys:            w.keys,
		AccessTokenTTL:  w.cfg.Auth.AccessTokenTTL,
		SessionTTL:      w.cfg.Auth.SessionTTL,
		RefreshDeadline: w.cfg.Auth.RefreshDeadline,
		// The periodic job that deletes the expired sessions (M2 design 3.15).
		SessionCleanupInterval: w.cfg.Auth.SessionCleanupInterval,
		Password:               passwordHashing(w.cfg.Auth.Password),
		RateLimits: identity.RateLimits{
			Limiter:      w.limiter,
			LoginIP:      bucket(w.limiter, "login_ip", w.cfg.RateLimit.LoginIP),
			LoginIPEmail: bucket(w.limiter, "login_ip_email", w.cfg.RateLimit.LoginIPEmail),
			RegisterIP:   bucket(w.limiter, "register_ip", w.cfg.RateLimit.RegisterIP),
			PasswordUser: bucket(w.limiter, "password_user", w.cfg.RateLimit.PasswordUser),
		},
	})
}

// auditModule takes no other module's: the call log, which stamps each
// call with the business clock's moment and writes it on a goroutine of its
// own, apart from any business transaction (M8 P3a spec §2.7, R5).
func (w *wiring) auditModule() *audit.Module {
	return audit.New(audit.Deps{Pool: w.pool, Clock: w.businessClock, Logger: w.logger})
}

// assetModule takes the AssetAccess of workspace, project and issue (w.ws,
// w.proj, w.issues).
func (w *wiring) assetModule() (*asset.Module, error) {
	files := w.cfg.Files
	return asset.New(asset.Deps{Events: w.events, RuntimeNow: w.assets.runtimeNow, Transfer: w.assets.transfer, Sealing: w.assets.sealing, Ports: w.assetPorts, Objects: w.assets.store, Inventory: w.assets.store, Temporary: w.assets.store, JobTx: w.tx.patient,
		Files: asset.Files{TransferConfig: files.TransferConfig, UploadTTL: files.UploadTTL, OperationTimeout: files.OperationTimeout,
			CleanupInterval: files.CleanupInterval, CleanupBatch: files.CleanupBatch, CleanupBudget: files.CleanupBudget},
		PurgeAfter: w.cfg.Cleanup.PurgeAfter,
		ReadTx:     w.tx.snapshots, CallerCheck: w.identityPorts.CredentialCheck, UploadSigner: w.assets.store, ReadSigner: w.assets.store,
		Parents: assetParentReader{workspaces: w.workspacePorts.AssetParents, projects: w.projectPorts.AssetParents, issues: w.issuePorts.AssetParents},
		Access:  assetapp.AccessDeps{Hosts: assetHostAccess{workspaces: w.ws.AssetAccess(), projects: w.proj.AssetAccess(), issues: w.issues.AssetAccess()}, Workspaces: assetWorkspaceLocks{parents: w.workspacePorts.AssetParents}, Projects: assetProjectLocks{projects: w.projectPorts.IssueProjects}, Drafts: assetDraftLocks{parents: w.issuePorts.AssetParents}, Caller: w.identityPorts.CredentialLock, Gate: forAssetWrites(w.projectWrites), Tx: w.tx.requests, CredentialClock: w.businessClock, Clock: w.businessClock},
	})
}
