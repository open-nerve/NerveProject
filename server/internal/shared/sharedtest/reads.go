package sharedtest

import (
	"slices"
	"strings"
	"unicode"
)

// reads are the names of the port calls that change nothing. WantWrites wants
// every other call named, so one that is missing here fails a test, and a
// write under a new verb never passes for a read. A word with a star is every
// name that begins with it: "Get*" is GetIssue. A name whose first word could
// begin a write's as well, as an entity's name that is a verb too, is written
// whole. TestEachPortMethodIsAReadOrAWrite holds the ports' methods to this
// list and its own list of the writes.
var reads = []string{
	// What is asked of the store and of the other modules.
	"Active*", "Activities", "Ancestry", "API*", "ArchiveProjects", "Asset*", "Assignee*", "Attachment*", "Comments", "CommentReaction",
	"CommentReactions", "CommentText", "Count*", "Cycle*", "Cycles*", "Deleted*", "Deletions", "Description*", "DisplayNames", "DraftAssetIDs",
	"Facts", "Favorite", "Favorites", "Find*", "Get*", "Greatest*", "Has*", "Head", "Historical", "Holds*", "HookForDelivery", "Identifier*",
	"Identifiers", "Inspect", "Intake*", "Invitation*", "Is*", "IssueByNumber", "IssuePlaces", "IssueReaction", "IssueReactions", "IssueRefRows",
	"IssueRefs", "IssueSummaries", "LabelByID", "Labels", "Latest*", "LinkURLExists", "Links", "List*", "Lowest*", "Member*", "Memberships",
	"MentionIDs", "MentionMembers", "Module*", "Modules", "Navigation*", "Notification*", "OpenCycleIDs", "OpenModuleIDs", "OpenTargets",
	"Password*", "Preferences", "ProjectAttachmentCounts", "ProjectCycleDates", "ProjectFacts", "ProjectFactsMany", "ProjectIssuesRemain",
	"ProjectTargets", "ProjectViews", "Public*", "PurgeAssetCandidates", "Read*", "Readable", "Recent*", "Related", "Relations", "Roles",
	"Search", "Session*", "Slug*", "Sole*", "State*", "States", "Sub*", "Subscriber*", "Subtree", "Targets", "TransferBudget", "Undeleted*",
	"Unfiltered*", "View", "ViewTargets", "Visible", "Webhook*", "Workspace*",
	// What decides, checks, encodes or fetches.
	"Admit", "AllowSignup", "ASCII", "Build", "Check*", "Clean", "Crawl", "Decide*", "DecodeCreatePayload", "Hash", "HiddenFrom", "Issue", "KeyID",
	"Open", "Place", "Render", "SignRead", "SignUpload", "Tag", "Validate", "Verify",
	// The locks and the write gate.
	"Enter", "Lock*", "Share*",
	// What fakes log under a name that is no method of these ports: the
	// transaction's beginning and end, the gate's leaving, the decision, and,
	// in navigation's words, a project's targets and views and the check of a
	// list's settings.
	"Authorize", "Begin", "End", "Leave", "Project", "Words",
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
