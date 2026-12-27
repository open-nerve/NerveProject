package postgresadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// ProjectDeletion soft-deletes a deleted project's work-item side, archived
// work items too (delete_rows.sql), in the global order of M4 design 3.5: the
// drafts, the work items, then the rows under them, their intake rows first
// (M7 P2a spec 2.10), the cycle and module memberships after the labels (M6
// P3a spec 2.5). A relation hangs from two projects, so relations says which
// of a batch go with this one.
func (s *Store) ProjectDeletion(relations *app.RelationDeletions) []rowdeletion.Step {
	return []rowdeletion.Step{
		rowdeletion.Rows("draft_issues", s.queries, (*gen.Queries).DeleteProjectDraftRows),
		rowdeletion.Rows("issues", s.queries, (*gen.Queries).DeleteProjectIssueRows),
		rowdeletion.Rows("intake_issues", s.queries, (*gen.Queries).DeleteProjectIntakeRows),
		rowdeletion.Rows("issue_assignees", s.queries, (*gen.Queries).DeleteProjectAssigneeRows),
		rowdeletion.Rows("issue_labels", s.queries, (*gen.Queries).DeleteProjectLabelRows),
		rowdeletion.Rows("cycle_issues", s.queries, (*gen.Queries).DeleteProjectCycleRows),
		rowdeletion.Rows("module_issues", s.queries, (*gen.Queries).DeleteProjectModuleRows),
		{Table: "issue_relations", Delete: func(ctx context.Context, b rowdeletion.Batch) (rowdeletion.Progress, error) {
			progress, err := relations.ForProject(ctx, app.RowBatch{ProjectID: b.Parent, After: b.After, Limit: b.Limit, By: b.By, At: b.At})
			return rowdeletion.Progress(progress), err
		}},
		rowdeletion.Rows("issue_links", s.queries, (*gen.Queries).DeleteProjectLinkRows),
		rowdeletion.Rows("issue_subscribers", s.queries, (*gen.Queries).DeleteProjectSubscriberRows),
		rowdeletion.Rows("issue_mentions", s.queries, (*gen.Queries).DeleteProjectMentionRows),
		rowdeletion.Rows("issue_comments", s.queries, (*gen.Queries).DeleteProjectCommentRows),
		rowdeletion.Rows("issue_reactions", s.queries, (*gen.Queries).DeleteProjectReactionRows),
		rowdeletion.Rows("comment_reactions", s.queries, (*gen.Queries).DeleteProjectCommentReactionRows),
		rowdeletion.Rows("issue_activities", s.queries, (*gen.Queries).DeleteProjectActivityRows),
		rowdeletion.Rows("issue_description_versions", s.queries, (*gen.Queries).DeleteProjectDescriptionVersionRows),
	}
}

// WorkspaceDraftDeletion soft-deletes a deleted workspace's drafts of no
// project; a project's go with the project.
func (s *Store) WorkspaceDraftDeletion() []rowdeletion.Step {
	return []rowdeletion.Step{rowdeletion.Rows("draft_issues", s.queries, (*gen.Queries).DeleteWorkspaceDraftRows)}
}
