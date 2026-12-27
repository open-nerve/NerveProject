package app

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// reachingWrite is the form of a write across projects (convention 7, M4
// design 3.5): on a work item, and on others besides, reach, each of its
// project or another of the workspace (createIssueRelations' other ends).
// Each it reaches is read and decided on issue.read without a lock first, so
// that one the caller may not reach takes no lock and no place in a gate, its
// project's above all, and leaves the work item unreached rather than
// answering the write; then the projects of the others, with the write's,
// are locked all at once in ascending id order (ProjectGate.LockMany), even
// when they are one, and each work item read and decided on again under them.
type reachingWrite struct {
	issueWrite
	reach []uuid.UUID
}

func (w reachingWrite) precheck(ctx context.Context, l Locks, actor shared.Actor) (scope, error) {
	i, err := w.see(ctx, l, actor)
	if err != nil {
		return scope{}, err
	}
	return l.reachAll(ctx, actor, i, w.reach)
}

func (w reachingWrite) lockAndDecide(ctx context.Context, l Locks, actor shared.Actor, s scope) (held, error) {
	locked, err := l.projects.LockMany(ctx, s.projects)
	if err != nil {
		return held{}, err
	}
	p, found := locked[s.project]
	if !found {
		return held{}, w.notFound
	}
	h, err := w.decideUnder(ctx, l, actor, s.project, p)
	if err != nil {
		return held{}, err
	}
	if h.reached, err = l.reachUnder(ctx, actor, h.issue, w.reach, s, locked); err != nil {
		return held{}, err
	}
	return h, nil
}

// end is a work item a write across projects reaches, or one of the two
// of a write on either of them, as its lock holds it: the work item and
// its project, read under the lock, and a grant: of a work item reached,
// the caller's on its project, as decided under the lock; of the work item
// a write names, held's (held.own); of the other of a write on either of
// two work items, none (held.instead). ok is false for a work item the
// write does not reach, and the rest is zero then.
type end struct {
	issue   domain.Issue
	project LockedProject
	grant   shared.Grant
	ok      bool
}

// own is the work item h's write names as an end of it: the work item and
// its project, as the lock holds them, and h's grant (held.grant); it is
// reached.
func (h held) own() end {
	return end{issue: h.issue, project: h.project, grant: h.grant, ok: true}
}

// ascending is ids in ascending order, each once, in a slice of its own:
// ids is left as it is. Its callers hand a port a set of ids in this
// form, whatever order they gathered it in: the projects whose gates a
// write enters and which it locks in this order (convention 7), as
// reachAll answers them, and others, such as an answer's parents
// (hideParents) or a new work item's subscribers (createIssue).
func ascending(ids []uuid.UUID) []uuid.UUID {
	return slices.Compact(slices.SortedFunc(slices.Values(ids), uuid.UUID.Compare))
}

// reachAll is the precheck of the work items ids that a write from the
// work item from reaches, before any lock (M4 design 3.5): each read and
// decided on without one (reach). It answers the scope of the write:
// from's project and those of the work items it reached, in ascending id
// order, each once, and which it reached; one it did not reach takes no
// lock. A failing read or decision is its error.
func (l Locks) reachAll(ctx context.Context, actor shared.Actor, from domain.Issue, ids []uuid.UUID) (scope, error) {
	s := scope{project: from.ProjectID, projects: []uuid.UUID{from.ProjectID}, reached: make([]bool, len(ids))}
	for n, id := range ids {
		e, err := l.reach(ctx, actor, from, id)
		if err != nil {
			return scope{}, err
		}
		if e.ok {
			s.reached[n] = true
			s.projects = append(s.projects, e.issue.ProjectID)
		}
	}
	s.projects = ascending(s.projects)
	return s, nil
}

// reachUnder reads again, under the lock, each work item of ids that the
// precheck reached (s.reached), and decides on it again (reach): its ends,
// in ids' order. One the precheck did not reach is not reached, and
// neither is one whose project is not among locked, deleted while the lock
// waited. A failing read or decision is its error.
func (l Locks) reachUnder(ctx context.Context, actor shared.Actor, from domain.Issue, ids []uuid.UUID, s scope,
	locked map[uuid.UUID]LockedProject) ([]end, error) {
	ends := make([]end, len(ids))
	for n, id := range ids {
		if !s.reached[n] {
			continue
		}
		e, err := l.reach(ctx, actor, from, id)
		if err != nil {
			return nil, err
		}
		if p, found := locked[e.issue.ProjectID]; e.ok && found {
			e.project = p
			ends[n] = e
		}
	}
	return ends, nil
}

// reach reads the work item id and decides whether a write from the work
// item from reaches it (M4 design 3.4, 3.10): the work item is there,
// undeleted, it is not from, it is of from's workspace, and actor sees it,
// on issue.read on its project, the guest rule first. ok is false for one
// it does not reach: a refusal of the decision is no error here. A failing
// read or decision is its error.
func (l Locks) reach(ctx context.Context, actor shared.Actor, from domain.Issue, id uuid.UUID) (end, error) {
	i, found, err := l.issues.GetIssue(ctx, id)
	switch {
	case err != nil:
		return end{}, err
	case !found || i.ID == from.ID || i.WorkspaceID != from.WorkspaceID:
		return end{}, nil
	}
	grant, err := l.decide(ctx, actor, domain.ActionRead, i.WorkspaceID, i.ProjectID, &i.IssueSummary, domain.ErrIssueNotFound)
	var refused *shared.Error
	switch {
	case errors.As(err, &refused):
		return end{}, nil
	case err != nil:
		return end{}, err
	}
	return end{issue: i, grant: grant, ok: true}, nil
}
