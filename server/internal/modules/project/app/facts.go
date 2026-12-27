package app

import (
	"context"
	"uuid"
)

// ProjectFacts are what a read, or a lock, of an undeleted project by its id
// answers, to the module's own use cases and to the other modules
// (project.Provide): where it is, whether it is archived, and its settings a
// write goes by, as they are under the lock. bootstrap gives each module its
// own value of the facts it uses. One more fact is a field here and a column
// of the three statements (by_id.sql).
type ProjectFacts struct {
	ID, WorkspaceID uuid.UUID
	Identifier      string
	Archived        bool
	// Timezone is what a cycle's status is read in.
	Timezone string
	// DefaultAssigneeID is nil for none, and ArchiveIn, in months, zero for a
	// project whose work items are never archived by themselves.
	DefaultAssigneeID *uuid.UUID
	ArchiveIn         int
	// The features that are turned on.
	CycleView, ModuleView, IssueViewsView, IntakeView bool
}

// ProjectFinder reads a project by its id, without a lock: what a read decides
// on, and what a write on the project reads first, to lock the workspace
// before the project (M3 design 3.6 convention 2). found is false when there
// is no such undeleted project.
type ProjectFinder interface {
	FindProject(ctx context.Context, id uuid.UUID) (p ProjectFacts, found bool, err error)
}

// ProjectLocks is the project store's side of the locks of a write on a
// project (Locks): the project's workspace, read first without a lock, and the
// project's own lock, held until the transaction ctx carries ends. found is
// false when there is no such undeleted project, one deleted while the lock
// waited too.
type ProjectLocks interface {
	ProjectFinder
	// LockProject locks the project FOR NO KEY UPDATE, the parent lock of a
	// write on it (M3 design 3.6 convention 2).
	LockProject(ctx context.Context, id uuid.UUID) (p ProjectFacts, found bool, err error)
	// ShareProject locks it FOR SHARE, the parent lock of a write under it
	// that leaves its row and its memberships as they are (M3 design 3.6).
	ShareProject(ctx context.Context, id uuid.UUID) (p ProjectFacts, found bool, err error)
}
