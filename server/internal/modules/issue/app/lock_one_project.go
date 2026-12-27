package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The two forms of a write on one project (write): on the project itself,
// and on a work item of it. Each locks the project's row alone
// (ProjectGate.Lock).

// projectWrite is a write on the project project itself: a creation in it, a
// submission to its intake, a draft's publication to it. gone answers a
// project that is not there, and unseen one that is there and that the
// caller does not see: both the project's 404 when he named it (onProject).
type projectWrite struct {
	project      uuid.UUID
	action       shared.Action
	gone, unseen error
}

// onProject is action on the project id, which the caller named.
func onProject(id uuid.UUID, action shared.Action) projectWrite {
	return projectWrite{project: id, action: action, gone: domain.ErrProjectNotFound, unseen: domain.ErrProjectNotFound}
}

// see reads the project without a lock, and decides the action on it for
// actor: its grant. A role the rule does not allow is the Authorizer's
// shared.Forbidden.
func (w projectWrite) see(ctx context.Context, l Locks, actor shared.Actor) (shared.Grant, error) {
	workspaceID, found, err := l.projects.Find(ctx, w.project)
	switch {
	case err != nil:
		return shared.Grant{}, err
	case !found:
		return shared.Grant{}, w.gone
	}
	return l.authorize(ctx, actor, w.action, shared.Target{WorkspaceID: workspaceID, ProjectID: w.project}, w.unseen)
}

func (w projectWrite) precheck(ctx context.Context, l Locks, actor shared.Actor) (scope, error) {
	if _, err := w.see(ctx, l, actor); err != nil {
		return scope{}, err
	}
	return scope{project: w.project, projects: []uuid.UUID{w.project}}, nil
}

// whenArchived is archivedRefuses: no write on a project is for an archived
// one.
func (w projectWrite) whenArchived() archivedRule { return archivedRefuses }

func (w projectWrite) lockAndDecide(ctx context.Context, l Locks, actor shared.Actor, _ scope) (held, error) {
	p, found, err := l.projects.Lock(ctx, w.project)
	switch {
	case err != nil:
		return held{}, err
	case !found:
		return held{}, w.gone
	}
	grant, err := l.authorize(ctx, actor, w.action, shared.Target{WorkspaceID: p.WorkspaceID, ProjectID: w.project}, w.unseen)
	if err != nil {
		return held{}, err
	}
	return held{project: p, grant: grant}, nil
}

// issueWrite is a write on the work item issue, whose project it is then on.
// notFound answers the caller the 404 of what he named, the work item or
// what is under it. check, nil for none, is the write's own guard, on the
// work item and the grant as read and decided before the lock, and again
// under it. archived is what the archive does to it, which refuses one that
// says nothing.
type issueWrite struct {
	issue    uuid.UUID
	action   shared.Action
	notFound error
	check    func(context.Context, domain.Issue, shared.Grant) error
	archived archivedRule
}

func (w issueWrite) whenArchived() archivedRule { return w.archived }

// see reads the work item without a lock, decides the action on it for actor
// (Locks.seeAs), and checks it.
func (w issueWrite) see(ctx context.Context, l Locks, actor shared.Actor) (domain.Issue, error) {
	i, grant, err := l.seeAs(ctx, actor, w.issue, w.action, w.notFound)
	if err != nil {
		return domain.Issue{}, err
	}
	return i, w.checked(ctx, i, grant)
}

func (w issueWrite) checked(ctx context.Context, i domain.Issue, grant shared.Grant) error {
	if w.check == nil {
		return nil
	}
	return w.check(ctx, i, grant)
}

func (w issueWrite) precheck(ctx context.Context, l Locks, actor shared.Actor) (scope, error) {
	i, err := w.see(ctx, l, actor)
	if err != nil {
		return scope{}, err
	}
	return scope{project: i.ProjectID, projects: []uuid.UUID{i.ProjectID}}, nil
}

func (w issueWrite) lockAndDecide(ctx context.Context, l Locks, actor shared.Actor, s scope) (held, error) {
	p, found, err := l.projects.Lock(ctx, s.project)
	switch {
	case err != nil:
		return held{}, err
	case !found:
		return held{}, w.notFound
	}
	return w.decideUnder(ctx, l, actor, s.project, p)
}

// decideUnder reads the work item again under the lock of its project
// projectID, p, decides on it again and checks it again. A work item no
// longer in the project is not there.
func (w issueWrite) decideUnder(ctx context.Context, l Locks, actor shared.Actor, projectID uuid.UUID, p LockedProject) (held, error) {
	i, found, err := l.issues.GetIssue(ctx, w.issue)
	switch {
	case err != nil:
		return held{}, err
	case !found || i.ProjectID != projectID:
		return held{}, w.notFound
	}
	grant, err := l.decide(ctx, actor, w.action, p.WorkspaceID, projectID, i.CreatedByID, w.notFound)
	if err != nil {
		return held{}, err
	}
	if err := w.checked(ctx, i, grant); err != nil {
		return held{}, err
	}
	return held{project: p, issue: i, grant: grant}, nil
}
