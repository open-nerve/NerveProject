package sharedtest

import (
	"slices"
	"strings"
	"unicode"
)

// reads are the names of the port calls that change nothing. WantWrites wants
// every other call named, so one that is missing here fails a test. A word with
// a star is every name that begins with it: "Get*" is GetIssue. Only a verb that
// asks or locks has one. Any other name is written whole, for what follows its
// first word may write: Session begins SessionForRefresh, and would begin a
// SessionRevokeAll as well. So a method that is new passes for a read by such a
// verb alone. TestEachPortMethodIsAReadOrAWrite holds the ports' methods to this
// list and its own list of the writes.
var reads = []string{
	"ReservedFile", "DraftEffects", "DraftRemoval", "SelectPersonal", "OwnDrafts", "RemainingPersonal",
	"Current", "Recent", "Locate", "Owned", "ApprovalBrowser", "NativeTree", "NativeRelations", "DeletionEffects", "Files", "Project",
	"Dictionary", "EffectiveTools", "LatestComments", "LoadIssue", "LoadSection", "Members", "Names", "Settings",
	"ValidateDestination", "CreationUsed", "WebhookGeneration", "ProjectNameTaken", "AdminProjectMembers",
	"ActiveClientBindings", "RegisteredOAuthClient", "Resolve", "Revalidate", "PermissionUsersForWorkspace",
	"Authenticate", "Recheck", "RecheckCurrent", "ProtectBrowser", "ProtectGrant", "ProtectLease",
	// What is asked of the store and of the other modules.
	"ActiveHooks", "ActiveRole", "ActiveRoles", "Activities", "Ancestry", "APITokenByHash", "APITokenByID", "ArchiveProjects", "AssetProject",
	"AssigneeIDs", "AttachmentCounts", "AttachmentIssue", "CommentReaction", "CommentReactions", "Comments", "CommentText", "Count*", "CycleAssignees",
	"CycleCompleted", "CycleCounts", "CycleItems", "CycleNames", "CyclePreferences", "Cycles", "CycleSnapshot", "CycleSnapshotCounts", "CyclesToFreeze",
	"CycleTargets", "DeletedAt", "Deletions", "DescriptionVersions", "DisplayNames", "DraftAssetIDs", "Facts", "Favorite", "Favorites", "Find*", "Get*",
	"GreatestFavoriteSequence", "GreatestSequence", "GreatestSortOrder", "Has*", "Head", "Historical", "Holds*", "HookForDelivery", "Identifier",
	"Identifiers", "IdentifierTaken", "Inspect", "IntakeOn", "InvitationByID", "InvitationPreview", "Is*", "IssueByNumber", "IssuePlaces",
	"IssueReaction", "IssueReactions", "IssueRefRows", "IssueRefs", "IssueSummaries", "LabelByID", "Labels", "LatestActivity",
	"LatestDescriptionVersion", "Links", "LinkURLExists", "List*", "LowestCycleSortOrder", "LowestModuleSortOrder", "LowestSortOrder", "MemberByID",
	"MemberExists", "MemberOf", "MemberProjectFacts", "Memberships", "MentionIDs", "MentionMembers", "ModuleCounts", "ModuleItems", "ModuleNames",
	"ModulePreferences", "Modules", "ModuleTargets", "NavigationIssuePlaces", "NavigationIssueRows", "NotificationIssue", "OpenCycleIDs",
	"OpenModuleIDs", "OpenTargets", "PasswordAccount", "Preferences", "ProjectAttachmentCounts", "ProjectCycleDates", "ProjectFacts",
	"ProjectFactsMany", "ProjectIssuesRemain", "ProjectTargets", "ProjectViews", "PublicProfiles", "PurgeAssetCandidates", "Read*", "Readable",
	"RecentVisits", "Related", "Relations", "Roles", "Search", "SessionCredential", "SessionForRefresh", "SlugTaken", "SoleAdmin", "State", "StateByID",
	"StateGroups", "StateInUse", "States", "SubIssueCounts", "SubIssues", "SubscriberIDs", "Subtree", "Targets", "TransferBudget", "UndeletedIDs",
	"UndeletedProjectIDs", "UnfilteredIssueSummaries", "View", "ViewTargets", "Visible", "WebhookCommentRow", "WebhookCycleRow", "WebhookIssueRow",
	"WebhookModuleRow", "WebhookProjectRow", "WorkspaceByID", "WorkspaceBySlug", "WorkspaceViews",
	// What decides, checks, encodes or fetches.
	"Admit", "AllowSignup", "ASCII", "Build", "Check*", "Clean", "Crawl", "Decide*", "DecodeCreatePayload", "Hash", "HiddenFrom", "Issue", "KeyID",
	"Open", "Place", "Render", "SignRead", "SignUpload", "Tag", "Validate", "Verify",
	// The locks and the write gate.
	"Enter", "Lock*", "Share*",
	// What fakes log under a name that is no method of these ports: the
	// transaction's beginning and end, the gate's leaving and the decision.
	"Authorize", "Begin", "Commit", "End", "Leave", "Rollback",
}

// changesNothing reports whether the port call name is one of reads.
func changesNothing(name string) bool {
	return slices.Contains(reads, name) || slices.Contains(reads, firstWord(name)+"*")
}

// firstWord is the first word of a name in camel case, an initialism whole:
// "Get" of GetIssue, "API" of APITokenByID.
func firstWord(name string) string {
	upper := 0
	for upper < len(name) && unicode.IsUpper(rune(name[upper])) {
		upper++
	}
	switch {
	case upper == len(name):
		return name
	case upper > 1:
		return name[:upper-1]
	}
	if at := strings.IndexFunc(name[1:], unicode.IsUpper); at >= 0 {
		return name[:at+1]
	}
	return name
}
