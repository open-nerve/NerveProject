package postgresadapter

import (
	"context"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// The statements of a deleted work item (app.IssueRowsDeleter,
// delete_issue.sql): its subtree, and the statements that soft-delete the
// subtree's undeleted rows of one table each.

// Subtree reads the undeleted work item id and each undeleted work item
// under it, however deep, archived ones too, in id order (M4 design 3.6,
// 3.9).
func (s *Store) Subtree(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	ids, err := s.queries(ctx).IssueSubtree(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("read the work items under work item %s: %w", id, err)
	}
	return ids, nil
}

// deletion is d as the statements take it; their parameters are of one
// shape.
func deletion(d app.IssueDeletion) gen.DeleteIssueRowsParams {
	return gen.DeleteIssueRowsParams{At: d.At, DeletedBy: d.By, IssueIds: d.IssueIDs}
}

// deletedRows is err, the deletion of the work items d's rows of what, as
// the deletion's error, which gives how many work items d deletes, not
// their ids: a subtree is bounded only by its project. nil is nil.
func deletedRows(err error, what string, d app.IssueDeletion) error {
	if err != nil {
		return fmt.Errorf("delete %s of %d work items: %w", what, len(d.IssueIDs), err)
	}
	return nil
}

// DeleteIssueRows soft-deletes the work items, archived or not.
func (s *Store) DeleteIssueRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueRows(ctx, deletion(d)), "the rows", d)
}

// DeleteIssueIntakeRows soft-deletes the work items' intake rows, whatever
// their status (M7 P2a spec 2.10).
func (s *Store) DeleteIssueIntakeRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueIntakeRows(ctx, gen.DeleteIssueIntakeRowsParams(deletion(d))), "the intake rows", d)
}

// DeleteIssueAssigneeRows soft-deletes the work items' assignees' rows.
func (s *Store) DeleteIssueAssigneeRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueAssigneeRows(ctx, gen.DeleteIssueAssigneeRowsParams(deletion(d))), "the assignees", d)
}

// DeleteIssueLabelRows soft-deletes the rows of the labels on the work
// items.
func (s *Store) DeleteIssueLabelRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueLabelRows(ctx, gen.DeleteIssueLabelRowsParams(deletion(d))), "the labels", d)
}

// DeleteIssueCycleRows soft-deletes the work items' cycle memberships.
func (s *Store) DeleteIssueCycleRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueCycleRows(ctx, gen.DeleteIssueCycleRowsParams(deletion(d))), "the cycle memberships", d)
}

// DeleteIssueModuleRows soft-deletes the work items' module memberships.
func (s *Store) DeleteIssueModuleRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueModuleRows(ctx, gen.DeleteIssueModuleRowsParams(deletion(d))), "the module memberships", d)
}

// DeleteIssueLinkRows soft-deletes the subtree's links, locked in id order.
func (s *Store) DeleteIssueLinkRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueLinkRows(ctx, gen.DeleteIssueLinkRowsParams(deletion(d))), "the links", d)
}

// DeleteIssueSubscriberRows soft-deletes the work items' subscribers'
// rows.
func (s *Store) DeleteIssueSubscriberRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueSubscriberRows(ctx, gen.DeleteIssueSubscriberRowsParams(deletion(d))), "the subscribers", d)
}

// DeleteIssueActivityRows soft-deletes the work items' activity.
func (s *Store) DeleteIssueActivityRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueActivityRows(ctx, gen.DeleteIssueActivityRowsParams(deletion(d))), "the activity", d)
}

// DeleteIssueCommentRows soft-deletes comment rows in the existing deletion sequence.
func (s *Store) DeleteIssueCommentRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueCommentRows(ctx, gen.DeleteIssueCommentRowsParams(deletion(d))), "the comments", d)
}

// DeleteIssueReactionRows soft-deletes reaction rows in the existing deletion sequence.
func (s *Store) DeleteIssueReactionRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueReactionRows(ctx, gen.DeleteIssueReactionRowsParams(deletion(d))), "the reactions", d)
}

// DeleteIssueCommentReactionRows soft-deletes comment reaction rows in the existing deletion sequence.
func (s *Store) DeleteIssueCommentReactionRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueCommentReactionRows(ctx, gen.DeleteIssueCommentReactionRowsParams(deletion(d))), "the comment reactions", d)
}

// DeleteIssueMentionRows soft deletes live rows in the requested subtree.
func (s *Store) DeleteIssueMentionRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueMentionRows(ctx, gen.DeleteIssueMentionRowsParams(deletion(d))), "the mentions", d)
}

// DeleteIssueDescriptionVersionRows soft deletes live rows in the requested subtree.
func (s *Store) DeleteIssueDescriptionVersionRows(ctx context.Context, d app.IssueDeletion) error {
	return deletedRows(s.queries(ctx).DeleteIssueDescriptionVersionRows(ctx, gen.DeleteIssueDescriptionVersionRowsParams(deletion(d))), "the description versions", d)
}
