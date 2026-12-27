package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Locks is the one way a write on the work-item side takes its lock and
// its decision (M4 design 3.5, decision point 1: B). Before any lock and
// outside the write's transaction, the precheck: the project, or the work
// item the write names and through it its project, read without a lock,
// and the decision on it, which answers every refusal there, so a caller
// who would be refused takes no lock at all, nor the project's place in
// the write gate. Then the write gate, waited for holding no connection
// and no lock (11.11). Then, in the write's transaction, the project's row
// FOR NO KEY UPDATE, its workspace's row not locked: the write's first
// lock, which every write on the project's work items, states, labels and
// memberships also takes, so they run one after another; the work item
// read again under it; and the decision again under it, which is final: a
// removal or a demotion that committed while the write waited is seen. A
// read of a work item takes the same decision on its project, without a
// lock (see), and a read in a workspace its decision in the workspace
// (seeWorkspace). Every decision on a work item applies the guest rule
// first (decide). A write of the caller's own subscription to a work item
// is the one exception (M7 P1a spec 2.4): share, the same precheck, then
// in the same transaction the work item's row FOR SHARE and the decision
// again on it, without the write gate and without the project's lock
// (lock_share.go). issue.New builds one Locks for every use case: none
// holds an Authorizer, a write gate or a transaction of its own. Its clock
// is the business clock, which the answer of a work item in full that has
// no moment of its own reads once at most, for a snoozed intake row's
// effective status (seenOne, M7 P2a spec 2.3); a write's answer is at the
// write's own moment (seenAt).
type Locks struct {
	projects    ProjectGate
	issues      IssueReader
	auth        shared.Authorizer
	gate        WriteGate
	tx          shared.TxManager
	attachments AttachmentCounter
	clock       Clock
}

// NewLocks returns the locks over project's gate, the work items' reads,
// the Authorizer, the write gate, write transactions, output attachment
// counts and the business clock.
func NewLocks(projects ProjectGate, issues IssueReader, auth shared.Authorizer, gate WriteGate, tx shared.TxManager, attachments AttachmentCounter,
	clock Clock) Locks {
	return Locks{projects: projects, issues: issues, auth: auth, gate: gate, tx: tx, attachments: attachments, clock: clock}
}

// write is a write on the work-item side, as Locks takes its lock: the
// project it is on, or the work item it names, issue, whose project it is
// then on; the action it decides; and the 404 of what the caller named. A
// write across projects (convention 7, M4 design 3.5) reaches other work
// items besides issue, each of its project, issue's or another of the
// workspace: reach, each decided on issue.read, a refusal of which leaves
// the work item unreached rather than answering the write
// (createIssueRelations' other ends). A write on either of two work items
// (deleteIssueRelation's, 3.10) names the other too, instead: its action
// is decided on issue, then, when that refuses, on instead, each on its
// own project; only both refusing refuse it, and both work items are read
// and both projects locked, whichever was decided on (lock_either.go).
// archived is what the archive does to it, which refuses one that says
// nothing.
type write struct {
	project  uuid.UUID
	issue    *uuid.UUID
	instead  *uuid.UUID
	action   shared.Action
	notFound error
	reach    []uuid.UUID
	check    func(context.Context, domain.Issue, shared.Grant) error
	archived archivedRule
}

// held is what a write holds under its lock: its project, locked; the
// work item it names, read under the lock, zero for a write on a project;
// the caller's grant on the project, as decided under the lock, whose
// OwnOnly says whether the guest rule hides others' work items from him
// (M4 design 3.4); for a write across projects, the work items of
// write.reach, in its order, as reached under the lock (reachUnder); and,
// for a write on either of two work items, the other, write.instead's, as
// read under the lock (eitherUnder), and the grant the decision that let
// the write through answered, on either work item's project.
type held struct {
	project LockedProject
	issue   domain.Issue
	grant   shared.Grant
	reached []end
	instead end
}

// run takes w's precheck, before any lock and outside any transaction;
// then the write gates of its projects, w's and, across projects, those of
// the work items it reaches, or, on either of two work items, those of
// both, all at once in ascending id order; then in one transaction w's
// lock and decision, the archive's refusal (w.archived), and runs fn in it
// with what they hold (M4 design 3.5, 11.11): w's whole write. It leaves the
// gates once the transaction has ended, on every path, a panic's too. A
// refusal of the precheck, the gate, the decision or the archive is its
// answer, and fn does not run.
func (l Locks) run(ctx context.Context, actor shared.Actor, w write, fn func(ctx context.Context, h held) error) error {
	w, s, err := l.precheck(ctx, actor, w)
	if err != nil {
		return err
	}
	leave, err := l.gate.Enter(ctx, s.projects...)
	if err != nil {
		return err
	}
	defer leave()
	return l.tx.WithinTx(ctx, func(ctx context.Context) error {
		h, err := l.lockAndDecide(ctx, actor, w, s)
		if err != nil {
			return err
		}
		if err := w.archived.refuse(h); err != nil {
			return err
		}
		return fn(ctx, h)
	})
}

// precheck decides w's action for actor before any lock and outside any
// transaction (M4 design 3.5), and answers w, on its project unless it is
// on either of two work items, with what it lets through to the lock
// (scope). For a write that names a work item: the work item read without
// a lock and the decision on it (seeAs); a work item that is not there,
// whose project actor does not see, or that the guest rule hides from
// him, answers the caller's w.notFound; across projects, then, each work item
// it reaches (reachAll). For one on either of two work items: both read
// without a lock, and the decisions on them (eitherOf).
// For one on a project: the project read without a lock and the decision
// on it; a project that is not there, or not visible to actor, is
// w.notFound. A role the rule does not allow is the Authorizer's
// shared.Forbidden. What it lets through, lockAndDecide decides again.
func (l Locks) precheck(ctx context.Context, actor shared.Actor, w write) (write, scope, error) {
	if w.instead != nil {
		s, err := l.eitherOf(ctx, actor, w)
		return w, s, err
	}
	if w.issue != nil {
		i, grant, err := l.seeAs(ctx, actor, *w.issue, w.action, w.notFound)
		if err != nil {
			return write{}, scope{}, err
		}
		if w.check != nil {
			if err := w.check(ctx, i, grant); err != nil {
				return write{}, scope{}, err
			}
		}
		w.project = i.ProjectID
		if w.reach == nil {
			return w, scope{projects: []uuid.UUID{w.project}}, nil
		}
		s, err := l.reachAll(ctx, actor, i, w.reach)
		return w, s, err
	}
	workspaceID, found, err := l.projects.Find(ctx, w.project)
	switch {
	case err != nil:
		return write{}, scope{}, err
	case !found:
		return write{}, scope{}, w.notFound
	}
	_, err = l.decide(ctx, actor, w.action, workspaceID, w.project, nil, w.notFound)
	return w, scope{projects: []uuid.UUID{w.project}}, err
}

// lockAndDecide takes w's lock and decides w's action under it, in the
// transaction ctx carries: the project's row FOR NO KEY UPDATE, or across
// projects s's rows (lockProjects); the work item w names read again; then
// the decision on the locked project, and on the work item as read again;
// across projects, then, each work item it reaches (reachUnder); on either
// of two work items, both read and decided on again (eitherUnder). It
// answers what they hold, the decision's grant too. A project deleted
// while the lock waited is w.notFound, and so is a work item deleted
// meanwhile, or no longer in the project, a project no longer visible to
// actor, and a work item the guest rule now hides from him; a role the
// rule no longer allows is the Authorizer's shared.Forbidden.
func (l Locks) lockAndDecide(ctx context.Context, actor shared.Actor, w write, s scope) (held, error) {
	locked, err := l.lockProjects(ctx, w, s)
	if err != nil {
		return held{}, err
	}
	if w.instead != nil {
		return l.eitherUnder(ctx, actor, w, locked)
	}
	p, found := locked[w.project]
	if !found {
		return held{}, w.notFound
	}
	h := held{project: p}
	var on *domain.Issue
	if w.issue != nil {
		i, found, err := l.issues.GetIssue(ctx, *w.issue)
		switch {
		case err != nil:
			return held{}, err
		case !found || i.ProjectID != w.project:
			return held{}, w.notFound
		}
		h.issue, on = i, &i
	}
	if h.grant, err = l.decide(ctx, actor, w.action, p.WorkspaceID, w.project, on, w.notFound); err != nil {
		return held{}, err
	}
	if w.check != nil {
		if err := w.check(ctx, h.issue, h.grant); err != nil {
			return held{}, err
		}
	}
	if w.reach != nil {
		if h.reached, err = l.reachUnder(ctx, actor, h.issue, w.reach, s, locked); err != nil {
			return held{}, err
		}
	}
	return h, nil
}

// see reads the undeleted work item id, archived or not, without a lock,
// and decides action on it for actor (M4 design 3.4, 3.5): a work item that
// is not there, whose project actor does not see, or that the guest rule
// hides from him, is issue.not_found; a role the rule does not allow is
// the Authorizer's shared.Forbidden. It answers the work item as read, and
// the decision's grant.
func (l Locks) see(ctx context.Context, actor shared.Actor, id uuid.UUID, action shared.Action) (domain.Issue, shared.Grant, error) {
	return l.seeAs(ctx, actor, id, action, domain.ErrIssueNotFound)
}

// seeAs decides visibility using the named resource's not-found value:
// seeChoosing, action whatever the work item.
func (l Locks) seeAs(ctx context.Context, actor shared.Actor, id uuid.UUID, action shared.Action, notFound error) (domain.Issue, shared.Grant, error) {
	return l.seeChoosing(ctx, actor, id, func(domain.Issue) shared.Action { return action }, notFound)
}

// seeChoosing reads the undeleted work item id, archived or not, once,
// without a lock, and decides for actor the action choose answers of the
// work item as read (decide), with notFound for the work item that is not
// there and for every 404 the decision answers. It answers the work item
// as read, and the decision's grant.
func (l Locks) seeChoosing(ctx context.Context, actor shared.Actor, id uuid.UUID, choose func(domain.Issue) shared.Action,
	notFound error) (domain.Issue, shared.Grant, error) {
	i, found, err := l.issues.GetIssue(ctx, id)
	switch {
	case err != nil:
		return domain.Issue{}, shared.Grant{}, err
	case !found:
		return domain.Issue{}, shared.Grant{}, notFound
	}
	grant, err := l.decide(ctx, actor, choose(i), i.WorkspaceID, i.ProjectID, &i, notFound)
	if err != nil {
		return domain.Issue{}, shared.Grant{}, err
	}
	return i, grant, nil
}

// seeProject decides action on the undeleted project projectID, archived
// or not, for actor, without a lock (M4 design 3.4): a project that is not
// there, or not visible to actor, is notFound; a role the rule does not
// allow is the Authorizer's shared.Forbidden. It answers the decision's
// grant, whose OwnOnly a read of the project's work items applies: a
// project's list reads so (ListIssues, ListIntakeIssues).
func (l Locks) seeProject(ctx context.Context, actor shared.Actor, action shared.Action, projectID uuid.UUID, notFound error) (shared.Grant, error) {
	workspaceID, found, err := l.projects.Find(ctx, projectID)
	switch {
	case err != nil:
		return shared.Grant{}, err
	case !found:
		return shared.Grant{}, notFound
	}
	return l.decide(ctx, actor, action, workspaceID, projectID, nil, notFound)
}

// seeWorkspace decides action in the workspace workspaceID for actor,
// without a lock (M4 design 3.4): a workspace of which actor is not an
// active member, or deleted, is workspace.not_found; a role the rule does
// not allow is the Authorizer's shared.Forbidden.
func (l Locks) seeWorkspace(ctx context.Context, actor shared.Actor, action shared.Action, workspaceID uuid.UUID) error {
	_, err := l.decide(ctx, actor, action, workspaceID, uuid.UUID{}, nil, domain.ErrWorkspaceNotFound)
	return err
}

// decide asks the Authorizer for action on the project projectID of the
// workspace workspaceID for actor, or in the workspace for a zero
// projectID, and, for an action on a work item, i, on it: the decision
// knows its creator (shared.Target.CreatorID), whom a rule may allow
// (AllowCreator). A project, or a workspace, not visible to actor is
// notFound, and so is a work item the guest rule hides from him (M4 design
// 3.4, 6.7): the project's guest who sees only his own work items
// (Grant.OwnOnly), a workspace admin among them, does not see one another
// created, before what the rule says of his role, so another's work item
// is as unknown to him as one that is not there (8.4). i is nil for an
// action on the project or in the workspace. It answers the Authorizer's
// grant, which a write keeps (held).
func (l Locks) decide(ctx context.Context, actor shared.Actor, action shared.Action, workspaceID, projectID uuid.UUID, i *domain.Issue,
	notFound error) (shared.Grant, error) {
	target := shared.Target{WorkspaceID: workspaceID, ProjectID: projectID}
	if i != nil && i.CreatedByID != nil {
		target.CreatorID = *i.CreatedByID
	}
	grant, err := l.auth.Authorize(ctx, actor, action, target)
	switch {
	case errors.Is(err, shared.ErrNotVisible):
		return shared.Grant{}, notFound
	case i != nil && i.HiddenFrom(actor.UserID, grant.OwnOnly):
		return shared.Grant{}, notFound
	}
	return grant, err
}
