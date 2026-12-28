package postgresadapter

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// issueTable is a table whose rows go with their work item: how they go with
// a deleted project (delete_rows.sql) and with a deleted work item
// (delete_issue.sql).
type issueTable struct {
	ofProject rowdeletion.Step
	ofIssue   app.IssueRowStep
}

// issueTables are the work items' table and those of the rows under them, in
// the global order of M4 design 3.5: the work items, then what hangs from
// them, their intake rows first, whatever their status (M7 P2a spec 2.10), the
// cycle and module memberships after the labels (M6 P3a spec 2.5). A relation
// hangs from two work items, of two projects maybe, so relations says which of
// them go.
func (s *Store) issueTables(relations *app.RelationDeletions) []issueTable {
	return []issueTable{
		issueRows(s, "issues", (*gen.Queries).DeleteProjectIssueRows, (*gen.Queries).DeleteIssueRows),
		issueRows(s, "intake_issues", (*gen.Queries).DeleteProjectIntakeRows, (*gen.Queries).DeleteIssueIntakeRows),
		issueRows(s, "issue_assignees", (*gen.Queries).DeleteProjectAssigneeRows, (*gen.Queries).DeleteIssueAssigneeRows),
		issueRows(s, "issue_labels", (*gen.Queries).DeleteProjectLabelRows, (*gen.Queries).DeleteIssueLabelRows),
		issueRows(s, "cycle_issues", (*gen.Queries).DeleteProjectCycleRows, (*gen.Queries).DeleteIssueCycleRows),
		issueRows(s, "module_issues", (*gen.Queries).DeleteProjectModuleRows, (*gen.Queries).DeleteIssueModuleRows),
		{
			ofProject: rowdeletion.Step{Table: "issue_relations", Delete: func(ctx context.Context, b rowdeletion.Batch) (rowdeletion.Progress, error) {
				progress, err := relations.ForProject(ctx, app.RowBatch{ProjectID: b.Parent, After: b.After, Limit: b.Limit, By: b.By, At: b.At})
				return rowdeletion.Progress(progress), err
			}},
			ofIssue: app.IssueRowStep{Table: "issue_relations", Delete: relations.ForIssues},
		},
		issueRows(s, "issue_links", (*gen.Queries).DeleteProjectLinkRows, (*gen.Queries).DeleteIssueLinkRows),
		issueRows(s, "issue_subscribers", (*gen.Queries).DeleteProjectSubscriberRows, (*gen.Queries).DeleteIssueSubscriberRows),
		issueRows(s, "issue_mentions", (*gen.Queries).DeleteProjectMentionRows, (*gen.Queries).DeleteIssueMentionRows),
		issueRows(s, "issue_comments", (*gen.Queries).DeleteProjectCommentRows, (*gen.Queries).DeleteIssueCommentRows),
		issueRows(s, "issue_reactions", (*gen.Queries).DeleteProjectReactionRows, (*gen.Queries).DeleteIssueReactionRows),
		issueRows(s, "comment_reactions", (*gen.Queries).DeleteProjectCommentReactionRows, (*gen.Queries).DeleteIssueCommentReactionRows),
		issueRows(s, "issue_activities", (*gen.Queries).DeleteProjectActivityRows, (*gen.Queries).DeleteIssueActivityRows),
		issueRows(s, "issue_description_versions", (*gen.Queries).DeleteProjectDescriptionVersionRows, (*gen.Queries).DeleteIssueDescriptionVersionRows),
	}
}

// issueRows is the table whose two deletions are each one generated
// statement: rowdeletion.Rows' of a project's batch, and one that takes the
// work items' ids. An error of the latter says how many they are, not which: a
// subtree is bounded only by its project.
func issueRows[B ~struct {
	At        time.Time
	DeletedBy uuid.UUID
	ParentID  uuid.UUID
	After     uuid.UUID
	Batch     int32
}, I ~struct {
	At        time.Time
	DeletedBy uuid.UUID
	IssueIds  []uuid.UUID
}](s *Store, table string, ofProject func(*gen.Queries, context.Context, B) ([]uuid.UUID, error), ofIssues func(*gen.Queries, context.Context, I) error) issueTable {
	return issueTable{
		ofProject: rowdeletion.Rows(table, s.queries, ofProject),
		ofIssue: app.IssueRowStep{Table: table, Delete: func(ctx context.Context, d app.IssueDeletion) error {
			if err := ofIssues(s.queries(ctx), ctx, I{At: d.At, DeletedBy: d.By, IssueIds: d.IssueIDs}); err != nil {
				return fmt.Errorf("delete the %s of %d work items: %w", table, len(d.IssueIDs), err)
			}
			return nil
		}},
	}
}

// ProjectDeletion soft-deletes a deleted project's work-item side, archived
// work items too: the drafts, then issueTables.
func (s *Store) ProjectDeletion(relations *app.RelationDeletions) []rowdeletion.Step {
	steps := []rowdeletion.Step{rowdeletion.Rows("draft_issues", s.queries, (*gen.Queries).DeleteProjectDraftRows)}
	for _, table := range s.issueTables(relations) {
		steps = append(steps, table.ofProject)
	}
	return steps
}

// IssueDeletion soft-deletes a deleted work item's subtree and its rows,
// issueTables.
func (s *Store) IssueDeletion(relations *app.RelationDeletions) []app.IssueRowStep {
	var steps []app.IssueRowStep
	for _, table := range s.issueTables(relations) {
		steps = append(steps, table.ofIssue)
	}
	return steps
}

// WorkspaceDraftDeletion soft-deletes a deleted workspace's drafts of no
// project; a project's go with the project.
func (s *Store) WorkspaceDraftDeletion() []rowdeletion.Step {
	return []rowdeletion.Step{rowdeletion.Rows("draft_issues", s.queries, (*gen.Queries).DeleteWorkspaceDraftRows)}
}
