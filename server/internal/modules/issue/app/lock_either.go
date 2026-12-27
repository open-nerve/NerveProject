package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// eitherWrite is the form of a write on either of two work items
// (deleteIssueRelation's, M4 design 3.10): it is the caller's to make when he
// may make it on either, decided on first, then, when that refuses, on
// second, each on its own project; only both refusing refuse it. Both are
// read, and both their projects locked all at once in ascending id order
// (convention 7), whichever was decided on, since the write writes on both.
// archived is what the archive, of either, does to it, which refuses one that
// says nothing.
type eitherWrite struct {
	first, second uuid.UUID
	action        shared.Action
	notFound      error
	archived      archivedRule
}

func (w eitherWrite) whenArchived() archivedRule { return w.archived }

// both reads the two work items. One not there is w.notFound.
func (w eitherWrite) both(ctx context.Context, l Locks) ([2]domain.Issue, error) {
	var items [2]domain.Issue
	for n, id := range []uuid.UUID{w.first, w.second} {
		i, found, err := l.issues.GetIssue(ctx, id)
		switch {
		case err != nil:
			return [2]domain.Issue{}, err
		case !found:
			return [2]domain.Issue{}, w.notFound
		}
		items[n] = i
	}
	return items, nil
}

func (w eitherWrite) precheck(ctx context.Context, l Locks, actor shared.Actor) (scope, error) {
	items, err := w.both(ctx, l)
	if err != nil {
		return scope{}, err
	}
	projects := ascending([]uuid.UUID{items[0].ProjectID, items[1].ProjectID})
	for _, id := range projects {
		_, found, err := l.projects.Find(ctx, id)
		if err != nil {
			return scope{}, err
		}
		if !found {
			return scope{}, w.notFound
		}
	}
	if _, err := w.decide(ctx, l, actor, items); err != nil {
		return scope{}, err
	}
	return scope{projects: projects}, nil
}

// lockAndDecide holds the first work item and its project, the second and
// its project (held.instead), and the grant that let the write through. A
// project deleted while the lock waited is w.notFound, as a work item is,
// before any decision.
func (w eitherWrite) lockAndDecide(ctx context.Context, l Locks, actor shared.Actor, s scope) (held, error) {
	locked, err := l.projects.LockMany(ctx, s.projects)
	if err != nil {
		return held{}, err
	}
	items, err := w.both(ctx, l)
	if err != nil {
		return held{}, err
	}
	p, foundFirst := locked[items[0].ProjectID]
	q, foundSecond := locked[items[1].ProjectID]
	if !foundFirst || !foundSecond {
		return held{}, w.notFound
	}
	grant, err := w.decide(ctx, l, actor, items)
	if err != nil {
		return held{}, err
	}
	return held{project: p, issue: items[0], grant: grant, instead: end{issue: items[1], project: q, ok: true}}, nil
}

// decide decides the action for actor on the first of items, then, when that
// refuses, on the second, each on its own project, the guest rule first (M4
// design 3.4, 3.10), and answers the grant of the decision that let the write
// through. Both refusing is w.notFound when actor sees neither, else the
// refusal of the first he sees, his role's (forbidden). A failing decision is
// its error.
func (w eitherWrite) decide(ctx context.Context, l Locks, actor shared.Actor, items [2]domain.Issue) (shared.Grant, error) {
	var refusal error
	for _, i := range items {
		grant, err := l.decide(ctx, actor, w.action, i.WorkspaceID, i.ProjectID, i.CreatedByID, domain.ErrIssueNotFound)
		var refused *shared.Error
		switch {
		case err == nil:
			return grant, nil
		case !errors.As(err, &refused):
			return shared.Grant{}, err
		case refusal == nil && !errors.Is(err, domain.ErrIssueNotFound):
			refusal = err
		}
	}
	if refusal == nil {
		refusal = w.notFound
	}
	return shared.Grant{}, refusal
}
