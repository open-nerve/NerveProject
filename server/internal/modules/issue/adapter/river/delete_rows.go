package riveradapter

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeleteRowsKind identifies the deletion of a deleted project's work items and
// drafts and all that hangs from them, or of a deleted workspace's drafts.
const DeleteRowsKind = "issue.delete_rows"

// WorkspaceDraftsScope is a deleted workspace's drafts of no project.
const WorkspaceDraftsScope = "workspace_drafts"

// DeleteRowsArgs keep the scope, the parent and its deletion's moment and
// account across retries.
type DeleteRowsArgs struct {
	Scope string    `json:"scope"`
	ID    uuid.UUID `json:"id"`
	At    time.Time `json:"at"`
	By    uuid.UUID `json:"by"`
}

func (DeleteRowsArgs) Kind() string { return DeleteRowsKind }

// Deletion is what the job deletes.
func (a DeleteRowsArgs) Deletion() rowdeletion.Deletion {
	return rowdeletion.Deletion{Scope: a.Scope, Parent: a.ID, At: a.At, By: a.By}
}

// EnqueueDeleteRows inserts, in a deletion's transaction, a job for each
// project it deleted and, for a workspace, one for the workspace's own rows,
// also when it had no project left.
func EnqueueDeleteRows(inserter rowdeletion.Inserter) func(context.Context, shared.ParentDeletion) error {
	enqueue := rowdeletion.Enqueue[DeleteRowsArgs](inserter)
	return func(ctx context.Context, d shared.ParentDeletion) error {
		jobs := make([]DeleteRowsArgs, len(d.Projects), len(d.Projects)+1)
		for n, project := range d.Projects {
			jobs[n] = DeleteRowsArgs{Scope: rowdeletion.ProjectScope, ID: project, At: d.At, By: d.By}
		}
		if d.WorkspaceID != uuid.Nil() {
			jobs = append(jobs, DeleteRowsArgs{Scope: WorkspaceDraftsScope, ID: d.WorkspaceID, At: d.At, By: d.By})
		}
		return enqueue(ctx, jobs)
	}
}
