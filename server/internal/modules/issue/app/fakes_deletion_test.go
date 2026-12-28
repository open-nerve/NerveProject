package app_test

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeDeletions is the work items' store as deleteIssue reads and writes it
// (app.SubtreeReader, app.RelationDeletionRows and the steps), each call
// logged: subtree is the work item's subtree, nil for the work item alone;
// deletions are the steps' arguments, one a table but the relations', in
// order; relationWrites counts the deletions of relations' rows.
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

// stepTables are the tables removalOver deletes from, around the relations'.
// Which tables there are and in what order is the store's to say
// (TestDeletionOrder).
var stepTables = []string{"issues", "intake_issues", "issue_links"}

// removalOver is the deletion core over w's work items: a step for each of
// stepTables, the relations' own before the last.
func removalOver(w *world, events shared.EventPublisher) *app.IssueRemoval {
	var steps []app.IssueRowStep
	for _, table := range stepTables {
		steps = append(steps, app.IssueRowStep{Table: table, Delete: func(ctx context.Context, d app.IssueDeletion) error {
			if err := w.log.add(ctx, "DeleteRows:"+table, d.IssueIDs); err != nil {
				return err
			}
			w.issues.deletions = append(w.issues.deletions, d)
			return nil
		}})
	}
	relations := app.IssueRowStep{Table: "issue_relations", Delete: app.NewRelationDeletions(w.issues, w.project).ForIssues}
	return app.NewIssueRemoval(app.IssueRemovalDeps{Events: events, Issues: w.issues, Rows: []app.IssueRowStep{steps[0], steps[1], relations, steps[2]}})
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
