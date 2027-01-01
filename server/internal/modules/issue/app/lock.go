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
// holds an Authorizer, a write gate or a transaction of its own.
type Locks struct {
	// Only a per-call copy can have scope. Keep this local to the
	// command: event consumers make their own decisions for their actors.
	scope    *WorkScope
	projects ProjectGate
	issues   IssueReader
	auth     shared.Authorizer
	gate     WriteGate
	tx       shared.TxManager
}

// NewLocks returns the locks over project's gate, the work items' reads,
// the Authorizer, the write gate and write transactions.
func NewLocks(projects ProjectGate, issues IssueReader, auth shared.Authorizer, gate WriteGate, tx shared.TxManager) Locks {
	return Locks{projects: projects, issues: issues, auth: auth, gate: gate, tx: tx}
}

// write is a write on the work-item side, as Locks takes its lock, in one of
// four forms, each a type that holds what its form names and nothing of
// another's: on a project (projectWrite), on a work item (issueWrite), on a
// work item and, across projects, on others it reaches (reachingWrite), and
// on either of two work items (eitherWrite). A form says what it decides
// before its lock, and under it, and what the archive does to it; when is
// run's.
type write interface {
	// precheck decides the write's action for actor before any lock and
	// outside any transaction (M4 design 3.5), and answers what it lets
	// through to the lock. A refusal of it is the write's answer. What it
	// lets through, lockAndDecide decides again.
	precheck(ctx context.Context, l Locks, actor shared.Actor) (scope, error)
	// lockAndDecide takes the write's lock in the transaction ctx carries,
	// the rows of s's projects FOR NO KEY UPDATE, and decides the write's
	// action again under it, on what it reads again there: a project or a
	// work item deleted while the lock waited, or that actor no longer sees,
	// is not there for him, and a role the rule no longer allows is the
	// Authorizer's shared.Forbidden. It answers what they hold.
	lockAndDecide(ctx context.Context, l Locks, actor shared.Actor, s scope) (held, error)
	// whenArchived is what the archive then does to the write.
	whenArchived() archivedRule
}

// scope is what a write's precheck lets through to its lock: the project of
// what it names, zero for a write on either of two work items; the projects
// it locks, in ascending id order, each once, that one among them; and,
// across projects, which of the work items it reaches the precheck reached,
// in reachingWrite.reach's order.
type scope struct {
	project  uuid.UUID
	projects []uuid.UUID
	reached  []bool
}

// held is what a write holds under its lock: its project, locked; the
// work item it names, read under the lock, zero for a write on a project;
// the caller's grant on the project, as decided under the lock, whose
// OwnOnly says whether the guest rule hides others' work items from him
// (M4 design 3.4); for a write across projects, the work items of
// reachingWrite.reach, in its order, as reached under the lock (reachUnder);
// and, for a write on either of two work items, its second, as read under
// the lock, and the grant the decision that let the write through answered,
// on either work item's project. states are the project's, once the write has
// read them under the lock (IssueUpdate.check), nil before.
type held struct {
	project LockedProject
	issue   domain.Issue
	grant   shared.Grant
	reached []end
	instead end
	states  []StateRef
}

// run takes w's precheck, before any lock and outside any transaction; then,
// in the write gates of its projects and one transaction (within), w's lock
// and decision, the archive's refusal (w.whenArchived), and runs fn with what
// they hold (M4 design 3.5, 11.11): w's whole write. A refusal of the
// precheck, the gate, the decision or the archive is its
// answer, and fn does not run.
func (l Locks) run(ctx context.Context, actor shared.Actor, w write, fn func(ctx context.Context, h held) error) error {
	s, err := w.precheck(ctx, l, actor)
	if err != nil {
		return err
	}
	return l.within(ctx, s, func(ctx context.Context) error {
		h, err := w.lockAndDecide(ctx, l, actor, s)
		if err != nil {
			return err
		}
		if err := w.whenArchived().refuse(h); err != nil {
			return err
		}
		return nativeLocked(ctx, func(ctx context.Context) error { return fn(ctx, h) })
	})
}

// within enters the write gates of s's projects, all at once in ascending id
// order, holding no connection and no lock while it waits, then runs fn in
// one write transaction. It leaves the gates once the transaction has ended,
// on every path, a panic's too. A refusal of the gate is its answer, and fn
// does not run.
func (l Locks) within(ctx context.Context, s scope, fn func(ctx context.Context) error) error {
	leave, err := l.gate.Enter(ctx, s.projects...)
	if err != nil {
		return err
	}
	defer leave()
	return l.tx.WithinTx(ctx, fn)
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
	grant, err := l.decide(ctx, actor, choose(i), i.WorkspaceID, i.ProjectID, i.CreatedByID, notFound)
	if err != nil {
		return domain.Issue{}, shared.Grant{}, err
	}
	return i, grant, nil
}

// seeProject decides action on the undeleted project projectID, archived
// or not, for actor, without a lock (M4 design 3.4; projectWrite.see). It
// answers the decision's grant, whose OwnOnly a read of the project's work
// items applies: a project's list reads so (ListIssues, ListIntakeIssues).
func (l Locks) seeProject(ctx context.Context, actor shared.Actor, action shared.Action, projectID uuid.UUID) (shared.Grant, error) {
	return onProject(projectID, action).see(ctx, l, actor)
}

// inWorkspace reports whether the project projectID is there, undeleted,
// and of the workspace workspaceID, read without a lock.
func (l Locks) inWorkspace(ctx context.Context, projectID, workspaceID uuid.UUID) (bool, error) {
	of, found, err := l.projects.Find(ctx, projectID)
	return found && of == workspaceID, err
}

// seeWorkspace decides action in the workspace workspaceID for actor,
// without a lock (M4 design 3.4): a workspace of which actor is not an
// active member, or deleted, is workspace.not_found; a role the rule does
// not allow is the Authorizer's shared.Forbidden.
func (l Locks) seeWorkspace(ctx context.Context, actor shared.Actor, action shared.Action, workspaceID uuid.UUID) error {
	_, err := l.authorize(ctx, actor, action, shared.Target{WorkspaceID: workspaceID}, domain.ErrWorkspaceNotFound)
	return err
}

// authorize asks the Authorizer for action on target, a project, or a
// workspace for a zero ProjectID, for actor. One not visible to him is
// notFound; a role the rule does not allow is the Authorizer's
// shared.Forbidden. It answers the Authorizer's grant.
func (l Locks) authorize(ctx context.Context, actor shared.Actor, action shared.Action, target shared.Target, notFound error) (shared.Grant, error) {
	if l.scope != nil && !l.scope.includes(target) {
		return shared.Grant{}, notFound
	}
	grant, err := l.auth.Authorize(ctx, actor, action, target)
	if l.scope != nil && l.scope.OwnOnly {
		grant.OwnOnly = true
	}
	if errors.Is(err, shared.ErrNotVisible) {
		return shared.Grant{}, notFound
	}
	return grant, err
}

// decide asks the Authorizer for action on a work item of the project
// projectID of the workspace workspaceID for actor (authorize): the decision
// knows its creator, nil when not known (shared.Target.CreatorID), whom a
// rule may allow (AllowCreator). A project not visible to actor is notFound,
// and so is a work item the guest rule hides from him (domain.HiddenFrom, M4
// design 3.4, 6.7): the project's guest who sees only his own work items
// (Grant.OwnOnly), a workspace admin among them, does not see one another
// created, before what the rule says of his role, so another's work item is
// as unknown to him as one that is not there (8.4). It answers the
// Authorizer's grant, which a write keeps (held).
func (l Locks) decide(ctx context.Context, actor shared.Actor, action shared.Action, workspaceID, projectID uuid.UUID, creator *uuid.UUID,
	notFound error) (shared.Grant, error) {
	target := shared.Target{WorkspaceID: workspaceID, ProjectID: projectID}
	if creator != nil {
		target.CreatorID = *creator
	}
	grant, err := l.authorize(ctx, actor, action, target, notFound)
	if domain.HiddenFrom(creator, actor.UserID, grant.OwnOnly) {
		return shared.Grant{}, notFound
	}
	return grant, err
}
