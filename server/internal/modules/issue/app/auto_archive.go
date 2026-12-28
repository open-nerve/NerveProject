package app

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AutoArchiveDeps supplies the system job's raw transaction manager, without
// request admission or conversion of PostgreSQL lock failures to HTTP errors.
// Planning answers the cycles and modules that keep a project's work items
// (M6 P3a spec R9). Events publishes a project's round's events at once (M7
// P1b spec R12).
type AutoArchiveDeps struct {
	Policies ArchivePolicies
	Projects ProjectGate
	States   StateCatalog
	Planning OpenPlanning
	Issues   AutoArchiveStore
	Tx       shared.TxManager
	Clock    Clock
	Events   shared.EventBatchPublisher
}

// AutoArchive archives inactive terminal issues, one committed project at a time.
type AutoArchive struct{ d AutoArchiveDeps }

func NewAutoArchive(d AutoArchiveDeps) *AutoArchive { return &AutoArchive{d: d} }

// Execute archives the inactive terminal work items of the projects whose
// policy asks for it, and answers how many it archived, committed. The
// candidates are read without a lock; then each in a transaction of its own
// (archiveProject), through shared.EachProject (M8 P5 spec §2.5, M6-18): a
// project's failure rolls back its own transaction alone and the run goes on
// to the next; the run's error joins the failures, bounded, each with its
// project's id and its chain whole (a lock timeout stays PostgreSQL's error),
// for River to retry, and a retry finds the projects committed with nothing
// left to archive. A context that ends stops the run before the next
// project, with the failures before it and its own error.
func (u *AutoArchive) Execute(ctx context.Context) (int, error) {
	if err := ctx.Err(); err != nil {
		return 0, err
	}
	projects, err := u.d.Policies.ArchiveProjects(ctx)
	if err != nil {
		return 0, err
	}
	return shared.EachProject(ctx, u.d.Tx, projects, u.archiveProject)
}

// archiveProject archives, in the transaction ctx carries, the inactive
// terminal work items of the project id, and answers how many. The policy is
// read again under the project's lock: a project deleted or archived since
// the scan, or whose policy is now off, is passed over.
func (u *AutoArchive) archiveProject(ctx context.Context, id uuid.UUID) (int, error) {
	p, found, err := u.d.Projects.Lock(ctx, id)
	if err != nil {
		return 0, err
	}
	if !found || p.Archived || p.ArchiveIn <= 0 {
		return 0, nil
	}
	states, err := u.d.States.States(ctx, id)
	if err != nil {
		return 0, err
	}
	var terminal []uuid.UUID
	for _, s := range states {
		if domain.Archivable(s.Group) {
			terminal = append(terminal, s.ID)
		}
	}
	if len(terminal) == 0 {
		return 0, nil
	}
	at := u.d.Clock.Now()
	// The work items of the cycles and modules open on at's day stay
	// (M6 P3a spec R9): read under the lock, on the same clock.
	cycles, modules, err := u.d.Planning.OpenTargets(ctx, id, at)
	if err != nil {
		return 0, err
	}
	ids, err := u.d.Issues.AutoArchive(ctx, AutoArchiveRows{ProjectID: id, StateIDs: terminal, OpenCycles: cycles, OpenModules: modules,
		Cutoff: at.Add(-time.Duration(p.ArchiveIn) * 30 * 24 * time.Hour), At: at})
	if err != nil {
		return 0, err
	}
	slices.SortFunc(ids, uuid.UUID.Compare)
	rows := make([]ActivityRow, len(ids))
	for i, issue := range ids {
		rows[i] = ActivityRow{ID: uuid.NewV7(), WorkspaceID: p.WorkspaceID, ProjectID: id, IssueID: issue, Activity: domain.AutoArchiveActivity(), At: at}
	}
	if len(rows) == 0 {
		return 0, nil
	}
	if err := u.d.Issues.InsertActivities(ctx, rows); err != nil {
		return 0, err
	}
	events := make([]shared.Event, len(ids))
	for i, issue := range ids {
		events[i] = shared.Event{ID: uuid.NewV7(), Type: domain.EventIssueArchived, OccurredAt: at, WorkspaceID: p.WorkspaceID, ProjectID: id,
			Entity: shared.EntityRef{Kind: "issue", ID: issue}, Changes: []shared.Change{activityChange(rows[i].Activity)}}
	}
	if err := u.d.Events.PublishAll(ctx, events); err != nil {
		return 0, err
	}
	return len(ids), nil
}
