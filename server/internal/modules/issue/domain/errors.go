package domain

import "github.com/open-nerve/NerveProject/server/internal/shared"

// The issue module's errors (M4 design 5.3). Its operations on a project
// answer the project module's codes for the project, and its operations in
// a workspace the workspace module's code for the workspace, which they
// declare too (M4 design 5.1), with those modules' details.
var (
	// ErrDraftNotFound conceals absent drafts, other owners and deleted projects.
	ErrDraftNotFound = shared.NewError(shared.KindNotFound, "issue.draft_not_found", "The draft does not exist, or you cannot see it.")
	// ErrDraftChanged refuses a change made on a draft that another has changed since, and
	// prevents following a project that changed while locks waited.
	ErrDraftChanged = shared.NewError(shared.KindConflict, "issue.draft_changed", "The draft has changed since. Read it again, then try again.")
	// ErrLinkNotFound conceals missing links and hidden parent issues alike.
	ErrLinkNotFound = shared.NewError(shared.KindNotFound, "issue.link_not_found", "The link does not exist, or you cannot see it.")
	// ErrLinkExists answers an exact duplicate live URL on this issue.
	ErrLinkExists = shared.NewError(shared.KindConflict, "issue.link_exists", "This work item already has this link.")
	// ErrMemberNotFound answers an absent or deleted target membership.
	ErrMemberNotFound = shared.NewError(shared.KindNotFound, "workspace.member_not_found", "The member does not exist, or you cannot see the workspace.")
	// ErrDescriptionVersionNotFound conceals missing versions and hidden parent issues.
	ErrDescriptionVersionNotFound = shared.NewError(shared.KindNotFound, "issue.description_version_not_found", "The description version does not exist, or you cannot see it.")
	// ErrReactionExists answers a duplicate live reaction of the caller.
	ErrReactionExists = shared.NewError(shared.KindConflict, "issue.reaction_exists", "You already have this reaction.")
	// ErrReactionNotFound answers a missing live reaction of the caller.
	ErrReactionNotFound = shared.NewError(shared.KindNotFound, "issue.reaction_not_found", "You do not have this reaction.")
	// ErrCommentNotFound conceals missing comments and hidden parent issues alike.
	ErrCommentNotFound = shared.NewError(shared.KindNotFound, "issue.comment_not_found", "The comment does not exist, or you cannot see it.")
	// ErrNotAuthor answers relative comment permissions after visibility succeeds.
	ErrNotAuthor = shared.NewError(shared.KindForbidden, "issue.not_author", "Only the author can edit a comment; only the author or a project administrator can delete it.")
	// ErrWorkspaceNotFound answers a workspace that does not exist, is
	// deleted, or of which the caller is not an active member (M3 design
	// 5.1, 8.2).
	ErrWorkspaceNotFound = shared.NewError(shared.KindNotFound, "workspace.not_found", "The workspace does not exist, or you are not a member of it.")
	// ErrProjectNotFound answers a project that does not exist, is deleted,
	// or that the caller does not see (M3 design 3.4, 8.2).
	ErrProjectNotFound = shared.NewError(shared.KindNotFound, "project.not_found", "The project does not exist, or you cannot see it.")
	// ErrProjectArchived answers a write on the work items of an archived
	// project (M4 design 3.8).
	ErrProjectArchived = shared.NewError(shared.KindConflict, "project.archived", "The project is archived; unarchive it to change it.")
	// ErrIssueNotFound answers a work item that does not exist or is
	// deleted, one whose project the caller does not see, one the guest rule
	// hides from him, and every miss of a work item's identifier after the
	// workspace, all with this one value (M4 design 3.4, 3.7, 5.3).
	ErrIssueNotFound = shared.NewError(shared.KindNotFound, "issue.not_found", "The work item does not exist, or you cannot see it.")
	// ErrIssueArchived answers a change of an archived work item, even one
	// that changes nothing (M4 design 3.8).
	ErrIssueArchived = shared.NewError(shared.KindConflict, "issue.archived", "The work item is archived; unarchive it to change it.")
	// ErrNotArchivable answers the archiving of a work item in a state of
	// neither the completed nor the cancelled group (M4 design 3.8).
	ErrNotArchivable = shared.NewError(shared.KindConflict, "issue.not_archivable",
		"Only a completed or cancelled work item can be archived; move it to such a state first.")
	// ErrCyclesDisabled answers a change of a work item's cycle, its
	// leaving one too, and a creation in a cycle, while the project's
	// cycles are turned off (M6 design 3.8, P3a spec R2): planning's code,
	// which the work item's writes declare too.
	ErrCyclesDisabled = shared.NewError(shared.KindConflict, "planning.cycles_disabled",
		"Cycles are turned off in this project; turn them on to change a work item's cycle.")
	// ErrModulesDisabled answers a change of a work item's modules, its
	// leaving one too, and a creation in modules, while the project's
	// modules are turned off (M6 design 3.8, P3a spec R2): planning's code.
	ErrModulesDisabled = shared.NewError(shared.KindConflict, "planning.modules_disabled",
		"Modules are turned off in this project; turn them on to change a work item's modules.")
	// ErrPlanningArchived answers a work item's joining an archived cycle
	// (M6 design 3.3, P3a spec R3): planning's code.
	ErrPlanningArchived = shared.NewError(shared.KindConflict, "planning.archived", "The cycle or module is archived; a work item cannot join it.")
	// ErrCycleCompleted answers a work item's joining a cycle that has
	// ended on the write's day in the project's time zone (M6 design 3.3,
	// P3a spec R2): planning's code.
	ErrCycleCompleted = shared.NewError(shared.KindConflict, "planning.cycle_completed", "The cycle is completed; a work item cannot join it.")
	// ErrRelationNotFound answers a relation that does not exist or is
	// deleted, and one neither of whose work items the caller sees, all
	// with this one value (M4 design 3.10, 5.3).
	ErrRelationNotFound = shared.NewError(shared.KindNotFound, "issue.relation_not_found",
		"The relation does not exist, or you cannot see either of its work items.")
	// ErrInTriage answers a change of a work item in its project's intake
	// (M7 P2a spec 2.6, R4) by the writes that guard their own work item:
	// its update, archiving and unarchiving, deletion, sub-items added
	// under it, and relations added from it; after the 404 and the 403,
	// before project.archived and issue.archived.
	ErrInTriage = shared.NewError(shared.KindConflict, "issue.in_triage",
		"The work item is in the project's intake; triage it before changing it.")
	// ErrIntakeDisabled answers a submission, a triage, a change and a
	// deletion of an intake work item, and an asset's write on a work item
	// in the intake, while the project's intake is turned off (M7 design
	// 3.11, P2a spec 2.4, 2.5, P2b spec 2.4, 2.5, P2c spec 2.2); reads go
	// on, and the rows stay for when it is turned on again.
	ErrIntakeDisabled = shared.NewError(shared.KindConflict, "issue.intake_disabled",
		"Intake is turned off in this project; turn it on to submit or triage work items.")
	// ErrIntakeNotFound answers a triage of a work item that does not
	// exist or is deleted, one the caller does not see, and one without an
	// intake row, all with this one value (M7 P2a spec 2.5).
	ErrIntakeNotFound = shared.NewError(shared.KindNotFound, "issue.intake_not_found",
		"The intake work item does not exist, or you cannot see it.")
	// ErrIntakeTransitionNotAllowed answers a triage that the intake row's
	// effective status does not allow (M7 P2a spec 2.5, R3): any from a
	// terminal status, and pending to pending.
	ErrIntakeTransitionNotAllowed = shared.NewError(shared.KindConflict, "issue.intake_transition_not_allowed",
		"The intake work item cannot move from its status to the one asked for.")
	// ErrIntakeClosed answers a content edit of a work item whose intake
	// row is stored accepted, declined or duplicate (M7 P2b spec 2.4, R5),
	// and an asset's write on a work item in the intake declined or a
	// duplicate (P2c spec 2.2): it is triaged, no longer an item to edit in
	// the intake.
	ErrIntakeClosed = shared.NewError(shared.KindConflict, "issue.intake_closed",
		"The intake work item has been accepted, declined or marked a duplicate; it can no longer be edited in the intake.")
)
