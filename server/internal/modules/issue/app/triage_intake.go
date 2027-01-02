package app

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// TriageIntakeIssueDeps supplies the events a triage other than an accept
// publishes to, lock orchestration, the update core an accept changes the
// work item's state through, the intake rows' store, the work items'
// store, the project's states and the clock.
type TriageIntakeIssueDeps struct {
	Events  shared.EventPublisher
	Locks   Locks
	Answers Answers
	Update  *IssueUpdate
	Intake  IntakeWriter
	Issues  IssueTriager
	States  StateCatalog
	Clock   Clock
}

// TriageIntakeIssue triages a work item of a project's intake (M7 P2a
// spec 2.5).
type TriageIntakeIssue struct{ d TriageIntakeIssueDeps }

// NewTriageIntakeIssue returns the use case.
func NewTriageIntakeIssue(d TriageIntakeIssueDeps) *TriageIntakeIssue {
	return &TriageIntakeIssue{d: d}
}

// Execute checks t's body (domain.CheckTriage), before any read; then
// Locks runs the write on the work item id, decided on intake.triage, its
// 404 issue.intake_not_found: its precheck, the work item read and the
// decision on it, the guest rule first, so that a work item not there,
// whose project the caller does not see or that the guest rule hides from
// him is that 404, then a role the rule does not allow 403, then a work
// item without an intake row that 404 again (hasIntakeRow), each the one
// value a random id answers; then the write gate, and in one transaction
// the project's lock, the work item read again, the decision and the
// intake row's check again (spec 2.5, pre-flight I9). Under them, in this
// order: the project archived refuses it, then its intake turned off
// (refuseIntakeOff); then the clock, read once: the project's lock, taken
// before this runs, is the request's last, so the moment comes after it,
// and every row the request writes is at it; the transition from the
// row's effective status at it (domain.IntakeFacts.Transition), else 409
// issue.intake_transition_not_allowed; the 422s that need the moment or a
// read under the lock (checked); an accept's state, the project's default
// state read under the lock, an error when there is none, it is of the
// triage group or the work item is in it already (acceptance), before
// anything is written; the intake row
// (IntakeWriter.TriageIntake); its activity, from the effective status to
// the new one, naming no duplicate's target (domain.TriageActivity, R7),
// whose change of intake, as an activity's row becomes one (M8 P2a spec 2.2),
// each triage's issue.updated carries. An accept then moves the work item
// to its state through the update core at the same moment (updateLocked,
// M7 P2a spec R6): the state's activity after the triage's, its completion,
// issue.updated, the change of intake first in it, before the state's
// (M8 P2a spec 2.8), and the work item read back as the caller sees it. Any
// other triage changes no work item and notifies no one: it publishes
// issue.updated, its one change that of intake, by the caller at the
// moment (M8 P2a spec 2.8); then the work item is read back and answered as
// the caller sees it at the triage's moment (Answers.seenAt), as an
// accept's is.
func (u *TriageIntakeIssue) Execute(ctx context.Context, id uuid.UUID, t domain.Triage) (domain.Issue, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Issue{}, err
	}
	if err := domain.CheckTriage(t); err != nil {
		return domain.Issue{}, err
	}
	w := issueWrite{issue: id, action: domain.ActionTriageIntake, notFound: domain.ErrIntakeNotFound, check: hasIntakeRow, archived: archivedItemAllows}
	var triaged domain.Issue
	err = u.d.Locks.run(ctx, actor, w, func(ctx context.Context, h held) error {
		if err := refuseIntakeOff(h.project); err != nil {
			return err
		}
		now := u.d.Clock.Now()
		from, err := h.issue.Intake.Transition(t.Status, now)
		if err != nil {
			return err
		}
		row, err := u.checked(ctx, actor.UserID, h, t, now)
		if err != nil {
			return err
		}
		var accept *domain.IssuePatch
		accept, h.states, err = u.acceptance(ctx, h, t)
		if err != nil {
			return err
		}
		if err := u.d.Intake.TriageIntake(ctx, row); err != nil {
			return err
		}
		s := stamp{workspace: h.issue.WorkspaceID, project: h.issue.ProjectID, issue: id, by: actor.UserID, at: now}
		a := domain.TriageActivity(from, t.Status)
		if err := u.d.Issues.InsertActivities(ctx, s.activity([]domain.Activity{a})); err != nil {
			return err
		}
		intake := []shared.Change{activityChange(a)}
		if accept != nil {
			triaged, err = u.d.Update.updateLocked(ctx, actor.UserID, h, *accept, moment(now), intake, nil)
			return err
		}
		if err := u.d.Events.Publish(ctx, s.event(domain.EventIssueUpdated, intake)); err != nil {
			return err
		}
		back, err := readBack(ctx, u.d.Issues, id)
		if err != nil {
			return err
		}
		triaged, err = u.d.Answers.seenAt(ctx, actor.UserID, h.grant, back, moment(now))
		return err
	})
	if err != nil {
		return domain.Issue{}, err
	}
	return triaged, nil
}

// hasIntakeRow is the check (issueWrite.check) of the work item i of a write
// on an intake item, as read before the lock and again under it: one
// without an undeleted intake row is 404 issue.intake_not_found, the value
// of one not there. A triage's and a deletion's check (M7 P2a spec 2.5,
// P2b spec 2.5), and the first of a content edit's (intakeEditor, P2b spec
// 2.4).
func hasIntakeRow(_ context.Context, i domain.Issue, _ shared.Grant) error {
	if i.Intake == nil {
		return domain.ErrIntakeNotFound
	}
	return nil
}

// checked is the triage t of the work item h holds, by the caller actor,
// as its intake row is written at now, once the 422s that need the moment
// or a read under the lock pass (spec 2.5): a snooze's time, at the
// microsecond, after now (domain.CheckSnoozedTill); a duplicate's target
// one it may duplicate (duplicable), else 422 not_allowed on
// duplicate_to_id. CheckTriage has given each its field and no other.
func (u *TriageIntakeIssue) checked(ctx context.Context, actor uuid.UUID, h held, t domain.Triage, now time.Time) (IntakeTriage, error) {
	row := IntakeTriage{IssueID: h.issue.ID, Status: t.Status, By: actor, At: now}
	switch t.Status {
	case domain.IntakeSnoozed:
		till, err := domain.CheckSnoozedTill(*t.SnoozedTill, now)
		if err != nil {
			return IntakeTriage{}, err
		}
		row.SnoozedTill = &till
	case domain.IntakeDuplicate:
		ok, err := u.duplicable(ctx, actor, h, *t.DuplicateToID)
		if err != nil {
			return IntakeTriage{}, err
		}
		if !ok {
			return IntakeTriage{}, shared.Invalid(domain.DuplicateNotAllowed())
		}
		row.DuplicateToID = t.DuplicateToID
	}
	return row, nil
}

// duplicable reports whether the work item h holds, which the caller actor
// triages, may duplicate the work item target (spec 2.5, design 3.5): one
// other than itself, which is not read; undeleted, archived or not
// (pre-flight m6); of its project; seen by him there, the guest rule with
// his grant on it, h's (Issue.HiddenFrom); not in the project's intake. Each
// it is not answers the same false, read under the lock.
func (u *TriageIntakeIssue) duplicable(ctx context.Context, actor uuid.UUID, h held, target uuid.UUID) (bool, error) {
	if target == h.issue.ID {
		return false, nil
	}
	i, found, err := u.d.Issues.GetIssue(ctx, target)
	if err != nil {
		return false, err
	}
	return found && i.ProjectID == h.issue.ProjectID && !i.HiddenFrom(actor, h.grant.OwnOnly) && !i.InTriage(), nil
}

// acceptance is the change the triage t makes to the work item h holds
// through the update core (R6): none, nil, unless t accepts it; an
// accept's moves it to the project's default state, read under the lock
// (pickState) with the others, which it answers for the core. What cannot be is an error, found before anything is
// written: a project without a default state, as for a creation; one whose
// default state is of the triage group, into which an accept would leave
// the work item in Triage while its intake row says accepted, against the
// row's agreement with the state (spec 2.3); a default state the work item
// is in already, which the accept would leave it in, changing nothing,
// while its intake row, not yet accepted, says otherwise: the same
// agreement broken (M7 P2b spec 2.2, n1).
func (u *TriageIntakeIssue) acceptance(ctx context.Context, h held, t domain.Triage) (*domain.IssuePatch, []StateRef, error) {
	if t.Status != domain.IntakeAccepted {
		return nil, nil, nil
	}
	states, err := u.d.States.States(ctx, h.issue.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	state, found := pickState(states, nil)
	switch {
	case !found:
		return nil, nil, fmt.Errorf("project %s has no default state", h.issue.ProjectID)
	case state.Group == domain.GroupTriage:
		return nil, nil, fmt.Errorf("project %s has its default state %s in the triage group", h.issue.ProjectID, state.ID)
	case state.ID == h.issue.StateID:
		return nil, nil, fmt.Errorf("work item %s, not yet accepted, is in its project's default state %s already", h.issue.ID, state.ID)
	}
	return &domain.IssuePatch{StateID: &state.ID}, states, nil
}
