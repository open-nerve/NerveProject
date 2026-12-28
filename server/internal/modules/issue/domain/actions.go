package domain

import "github.com/open-nerve/NerveProject/server/internal/shared"

// The issue module's actions: the keys of its rows in the access module's
// rule table (M4 design 3.4).
const (
	// ActionDraftWrite allows personal draft operations for workspace admins and members.
	ActionDraftWrite shared.Action = "issue_draft.write"
	// ActionListMemberIssues reads member relationships for workspace admins and members.
	ActionListMemberIssues shared.Action = "member_issue.list"
	// ActionReadDescriptionVersion reads saved descriptions for admins and members.
	ActionReadDescriptionVersion shared.Action = "issue_description_version.read"
	// ActionWriteReaction adds or removes the caller's reaction on a visible issue or comment.
	ActionWriteReaction shared.Action = "issue_reaction.write"
	// ActionCreateComment creates a comment on a visible work item.
	ActionCreateComment shared.Action = "issue_comment.create"
	// ActionWriteComment gates edits and deletions before relative author checks.
	ActionWriteComment shared.Action = "issue_comment.write"
	// ActionCreate is creating a work item in a project.
	ActionCreate shared.Action = "issue.create"
	// ActionRead is reading a work item of a project.
	ActionRead shared.Action = "issue.read"
	// ActionUpdate is changing a work item of a project.
	ActionUpdate shared.Action = "issue.update"
	// ActionDelete is deleting a work item of a project.
	ActionDelete shared.Action = "issue.delete"
	// ActionArchive is archiving and unarchiving a work item of a project.
	ActionArchive shared.Action = "issue.archive"
	// ActionSearch is looking for a work item in a workspace: finding one
	// by its identifier, which then reads it as ActionRead.
	ActionSearch shared.Action = "issue.search"
	// ActionSubmitIntake is submitting a work item to a project's intake
	// (M7 design 3.10, P2a spec 2.4).
	ActionSubmitIntake shared.Action = "intake.submit"
	// ActionTriageIntake is triaging a work item of a project's intake (M7
	// design 3.10, P2a spec 2.5).
	ActionTriageIntake shared.Action = "intake.triage"
	// ActionReadIntake is listing a project's intake (M7 design 3.10, P2b
	// spec 2.3).
	ActionReadIntake shared.Action = "intake.read"
	// ActionUpdateIntake is changing the content of a work item of a
	// project's intake (M7 design 3.10, P2b spec 2.4), and writing its
	// assets, its description's images and its attachments, while it is in
	// the intake (M7 design 3.6, P2c spec 2.2); that one who is not the
	// project's admin submitted it, and what a guest changes of its content,
	// are the use cases' relative rules.
	ActionUpdateIntake shared.Action = "intake.update"
	// ActionDeleteIntake is deleting a work item of a project's intake, or
	// the intake row of one accepted (M7 design 3.10, P2b spec 2.5).
	ActionDeleteIntake shared.Action = "intake.delete"
	// ActionCountIntake is counting, in a workspace, the pending work items
	// of the intakes of the projects the caller sees (P2b spec 2.6).
	ActionCountIntake shared.Action = "intake.count"
	// ActionListWorkspaceIssues is listing, in a workspace, the work items
	// of the projects the caller sees (M7 design 3.10, P3a spec 2.3).
	ActionListWorkspaceIssues shared.Action = "workspace_issue.list"
)

// Actions lists the module's actions. bootstrap's test holds the union of
// every module's Actions equal to the rule table's keys (M3 design 3.4).
func Actions() []shared.Action {
	return []shared.Action{ActionDraftWrite, ActionListMemberIssues, ActionReadDescriptionVersion, ActionWriteReaction, ActionCreate, ActionRead,
		ActionUpdate, ActionDelete, ActionArchive, ActionSearch, ActionCreateComment, ActionWriteComment,
		ActionSubmitIntake, ActionTriageIntake, ActionReadIntake, ActionUpdateIntake, ActionDeleteIntake, ActionCountIntake, ActionListWorkspaceIssues}
}
