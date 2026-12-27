package postgresadapter

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// Purger purges the module's tables, children before parents, so no parent's
// CASCADE takes a child's rows first. The comments, the drafts and the work
// items stay while one of protected refers to them.
func (s *Store) Purger(protected []purge.Reference) *purge.Purger {
	q := gen.New(s.pool)
	return purge.New([]purge.Step{
		purge.Rows("comment_reactions", q.PurgeCommentReactions),
		purge.Rows("issue_reactions", q.PurgeIssueReactions),
		purge.Rows("issue_mentions", q.PurgeIssueMentions),
		purge.Rows("issue_description_versions", q.PurgeIssueDescriptionVersions),
		purge.Rows("issue_activities", q.PurgeIssueActivities),
		purge.Protected("issue_comments", q.PurgeIssueCommentsCandidates, q.DeletePurgeIssueComments, protected),
		purge.Rows("issue_links", q.PurgeIssueLinks),
		purge.Rows("issue_relations", q.PurgeIssueRelations),
		purge.Rows("issue_assignees", q.PurgeIssueAssignees),
		purge.Rows("issue_labels", q.PurgeIssueLabels),
		purge.Rows("issue_subscribers", q.PurgeIssueSubscribers),
		purge.Protected("draft_issues", q.PurgeDraftIssuesCandidates, q.DeletePurgeDraftIssues, protected),
		purge.Rows("module_issues", q.PurgeModuleIssues),
		purge.Rows("cycle_issues", q.PurgeCycleIssues),
		purge.Rows("intake_issues", q.PurgeIntakeIssues),
		purge.Protected("issues", q.PurgeIssuesCandidates, q.DeletePurgeIssues, protected),
	})
}
