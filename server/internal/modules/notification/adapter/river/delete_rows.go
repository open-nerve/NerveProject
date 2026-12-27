package riveradapter

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeleteRowsKind identifies the deletion of a deleted project's notifications.
const DeleteRowsKind = "notification.delete_rows"

// DeleteRowsArgs keep the project and its deletion's moment and account
// across retries.
type DeleteRowsArgs struct {
	ProjectID uuid.UUID `json:"project_id"`
	At        time.Time `json:"at"`
	By        uuid.UUID `json:"by"`
}

func (DeleteRowsArgs) Kind() string { return DeleteRowsKind }

// Deletion is what the job deletes.
func (a DeleteRowsArgs) Deletion() rowdeletion.Deletion {
	return rowdeletion.Deletion{Scope: rowdeletion.ProjectScope, Parent: a.ProjectID, At: a.At, By: a.By}
}

// EnqueueDeleteRows inserts, in a deletion's transaction, the deletion of
// the notifications of each project it deleted.
func EnqueueDeleteRows(inserter rowdeletion.Inserter) func(context.Context, shared.ParentDeletion) error {
	enqueue := rowdeletion.Enqueue[DeleteRowsArgs](inserter)
	return func(ctx context.Context, d shared.ParentDeletion) error {
		jobs := make([]DeleteRowsArgs, len(d.Projects))
		for n, project := range d.Projects {
			jobs[n] = DeleteRowsArgs{ProjectID: project, At: d.At, By: d.By}
		}
		return enqueue(ctx, jobs)
	}
}
