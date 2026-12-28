package app_test

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// fakeDeletions is the work items' store as deleteIssue reads and writes it
// (app.IssueRowsDeleter), each call logged: subtree is the work item's
// subtree, nil for the work item alone; deletions are the deletion's calls'
// arguments, one a table, in order; relationWrites counts the deletions of
// relations' rows.
type fakeDeletions struct {
	log            *callLog
	subtree        []uuid.UUID
	deletions      []app.IssueDeletion
	relationWrites int
}

// Subtree logs the read and answers subtree, or the work item id alone
// when subtree is nil.
func (f *fakeDeletions) Subtree(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	if err := f.log.add(ctx, "Subtree", id); err != nil {
		return nil, err
	}
	if f.subtree == nil {
		return []uuid.UUID{id}, nil
	}
	return f.subtree, nil
}

// deleteRows logs a deletion of name's rows, d's work items', and keeps d,
// or answers the failure.
func (f *fakeDeletions) deleteRows(ctx context.Context, name string, d app.IssueDeletion) error {
	if err := f.log.add(ctx, name, d.IssueIDs); err != nil {
		return err
	}
	f.deletions = append(f.deletions, d)
	return nil
}

func (f *fakeDeletions) DeleteIssueRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueRows", d)
}

func (f *fakeDeletions) DeleteIssueAssigneeRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueAssigneeRows", d)
}

func (f *fakeDeletions) DeleteIssueLabelRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueLabelRows", d)
}

func (f *fakeDeletions) DeleteIssueIntakeRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueIntakeRows", d)
}

func (f *fakeDeletions) DeleteIssueCycleRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueCycleRows", d)
}

func (f *fakeDeletions) DeleteIssueModuleRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueModuleRows", d)
}

func (f *fakeDeletions) LockIssueRelationRows(ctx context.Context, d app.IssueDeletion) ([]app.RelationDeletionRow, error) {
	if err := f.log.add(ctx, "LockIssueRelationRows", d.IssueIDs); err != nil {
		return nil, err
	}
	return []app.RelationDeletionRow{{ID: d.IssueIDs[0], ProjectID: web, RelatedProjectID: web}}, nil
}
func (f *fakeDeletions) LockProjectRelationRows(context.Context, app.RowBatch) ([]app.RelationDeletionRow, error) {
	panic("unused")
}
func (f *fakeDeletions) DeleteLockedRelationRows(ctx context.Context, ids []uuid.UUID, by uuid.UUID, at time.Time) (int, error) {
	if err := f.log.add(ctx, "DeleteLockedRelationRows", ids); err != nil {
		return 0, err
	}
	f.relationWrites++
	return len(ids), nil
}

func (f *fakeDeletions) DeleteIssueSubscriberRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueSubscriberRows", d)
}

func (f *fakeDeletions) DeleteIssueActivityRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueActivityRows", d)
}

// DeleteIssueCommentRows soft-deletes comment rows in the existing deletion sequence.
func (f *fakeDeletions) DeleteIssueCommentRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueCommentRows", d)
}

// DeleteIssueReactionRows soft-deletes reaction rows in the existing deletion sequence.
func (f *fakeDeletions) DeleteIssueReactionRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueReactionRows", d)
}

// DeleteIssueCommentReactionRows soft-deletes reaction rows in the existing deletion sequence.
func (f *fakeDeletions) DeleteIssueCommentReactionRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueCommentReactionRows", d)
}

func (f *fakeDeletions) DeleteIssueMentionRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueMentionRows", d)
}

func (f *fakeDeletions) DeleteIssueDescriptionVersionRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueDescriptionVersionRows", d)
}

func (f *fakeDeletions) DeleteIssueLinkRows(ctx context.Context, d app.IssueDeletion) error {
	return f.deleteRows(ctx, "DeleteIssueLinkRows", d)
}
