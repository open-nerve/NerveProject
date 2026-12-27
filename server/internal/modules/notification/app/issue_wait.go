package app

import (
	"context"
	"fmt"
	"time"
	"uuid"
)

// issueWaitLimit is how long after its enqueueing the deletion of a deleted
// project's notifications waits for the project's work items to be deleted;
// past it each run fails, and River's retries and attempt limit take over
// (M7 P1b spec 2.8): a wait consumes no attempt, so it alone would never end.
const issueWaitLimit = time.Hour

// IssueWait holds the deletion of a deleted project's notifications until
// none of the project's work items is undeleted (spec 2.8, R3): a fan-out
// writes a work item's notifications under the work item's row FOR SHARE and
// only while the work item is undeleted, and issue.delete_rows takes each row
// FOR NO KEY UPDATE as it deletes it, so once every one is deleted no fan-out
// writes a notification of the project any more.
type IssueWait struct {
	issues     ProjectIssues
	runtimeNow func() time.Time
}

// NewIssueWait returns the wait.
func NewIssueWait(issues ProjectIssues, runtimeNow func() time.Time) *IssueWait {
	return &IssueWait{issues: issues, runtimeNow: runtimeNow}
}

// Remain tells whether the project's work items are still being deleted, and
// fails if they are issueWaitLimit after enqueued, the job's enqueueing.
func (w *IssueWait) Remain(ctx context.Context, project uuid.UUID, enqueued time.Time) (bool, error) {
	remain, err := w.issues.ProjectIssuesRemain(ctx, project)
	if err != nil || !remain {
		return false, err
	}
	if waited := w.runtimeNow().Sub(enqueued); waited >= issueWaitLimit {
		return false, fmt.Errorf("the work items of project %s are still not deleted %s after the deletion of its notifications was enqueued", project, waited)
	}
	return true, nil
}
