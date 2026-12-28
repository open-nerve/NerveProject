package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// IssueDeletion is a work item's deletion as its rows take it (M4 design
// 3.6, 3.9): the work items it deletes, the one asked for and each work
// item under it, however deep, archived ones too, its subtree; their project;
// and the moment and the account that every row it deletes is stamped with.
type IssueDeletion struct {
	ProjectID uuid.UUID
	IssueIDs  []uuid.UUID
	By        uuid.UUID
	At        time.Time
}

// SubtreeReader reads a deleted work item's subtree, in the transaction ctx
// carries, under its project's lock (M4 design 3.5, 3.6).
type SubtreeReader interface {
	// Subtree reads the undeleted work item and each undeleted work item
	// under it, however deep, archived ones too, in id order.
	Subtree(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error)
}

// IssueRowStep soft-deletes, in the transaction ctx carries, the undeleted
// rows of Table of the work items d deletes, at d.At by d.By, and leaves a
// row deleted before as it is.
type IssueRowStep struct {
	Table  string
	Delete func(ctx context.Context, d IssueDeletion) error
}

// DeleteIssueDeps supplies lock orchestration, the shared deletion core
// and the clock a deletion's moment is read from.
type DeleteIssueDeps struct {
	Locks  Locks
	Delete *IssueRemoval
	Clock  Clock
}

// DeleteIssue deletes a work item: DELETE /api/v0/issues/{issue_id} (M4
// design 3.5, 3.6, 5.1).
type DeleteIssue struct {
	d DeleteIssueDeps
}

// NewDeleteIssue returns the use case.
func NewDeleteIssue(d DeleteIssueDeps) *DeleteIssue {
	return &DeleteIssue{d: d}
}

// Execute runs, through Locks, the deletion of the work item id (M4 design
// 3.5, 3.6, 3.9, 11.11): its precheck, the work item read and the decision
// on issue.delete on it, the guest rule first: the project's admins may,
// and the member who made it (AllowCreator); then a work item in its
// project's intake refused (409 issue.in_triage, refuseTriage; M7 P2a spec
// 2.6), before any lock; then the project's write gate (503 server_busy);
// then in one transaction, the project FOR NO KEY UPDATE, the work item
// read again, the decision and the intake's refusal again, and under them
// the deletion itself (deleteLocked), its moment read from the use case's
// clock after its last lock.
func (u *DeleteIssue) Execute(ctx context.Context, id uuid.UUID) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	w := issueWrite{issue: id, action: domain.ActionDelete, notFound: domain.ErrIssueNotFound, check: refuseTriage, archived: archivedItemAllows}
	return u.d.Locks.run(ctx, actor, w, func(ctx context.Context, h held) error {
		return u.d.Delete.deleteLocked(ctx, actor.UserID, h, u.d.Clock)
	})
}
