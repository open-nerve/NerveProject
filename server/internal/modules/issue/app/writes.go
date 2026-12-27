package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// The pieces every write on a work item's rows shares (M4 design 3.5,
// 3.7): the state it may put the work item in and the state it is in,
// where its rows go, the accounts its activity names, and its answer.

// pickState is the state of states asked for, when it is there and not
// the triage state, or the default state when none is asked for (M4
// design 3.7); found is false when there is no such state. A creation's
// state and a change's new state are picked by it.
func pickState(states []StateRef, asked *uuid.UUID) (StateRef, bool) {
	for _, s := range states {
		if asked == nil && s.Default || asked != nil && s.ID == *asked && s.Group != domain.GroupTriage {
			return s, true
		}
	}
	return StateRef{}, false
}

// issueState is the state of states, its project's, that the work item i is
// in. A state that is none of them is an error, not a refusal: a work
// item's state is its project's.
func issueState(states []StateRef, i domain.Issue) (StateRef, error) {
	at := slices.IndexFunc(states, func(s StateRef) bool { return s.ID == i.StateID })
	if at < 0 {
		return StateRef{}, fmt.Errorf("work item %s is in state %s, which is not its project's", i.ID, i.StateID)
	}
	return states[at], nil
}

// stamp is where a write's rows under a work item go, and whose and when
// they are: the work item's workspace, project and id; the caller, who
// writes them, at the write's one moment.
type stamp struct {
	workspace, project, issue uuid.UUID
	by                        uuid.UUID
	at                        time.Time
}

// links are new rows under the work item of each of targets, in their
// order, each with a fresh id.
func (s stamp) links(targets []uuid.UUID) LinkRows {
	r := LinkRows{WorkspaceID: s.workspace, ProjectID: s.project, IssueID: s.issue, Targets: targets, By: s.by, At: s.at}
	for range targets {
		r.IDs = append(r.IDs, uuid.NewV7())
	}
	return r
}

// unlinks are the work item's rows of each of targets that a write
// removes.
func (s stamp) unlinks(targets []uuid.UUID) UnlinkRows {
	return UnlinkRows{IssueID: s.issue, Targets: targets, By: s.by, At: s.at}
}

// activity are the rows of the work item's activity, in their order, each
// with a fresh id, so that their ids ascend in it.
func (s stamp) activity(activities []domain.Activity) []ActivityRow {
	rows := make([]ActivityRow, len(activities))
	for i, a := range activities {
		rows[i] = ActivityRow{ID: uuid.NewV7(), WorkspaceID: s.workspace, ProjectID: s.project, IssueID: s.issue, Activity: a, ActorID: &s.by,
			At: s.at}
	}
	return rows
}

// assignees is the accounts ids with their display names, in their order,
// read through profiles; none for none. An account without one is an
// error: an assignee is, or was, a member of the project, and accounts are
// never deleted.
func assignees(ctx context.Context, profiles PublicProfiles, ids []uuid.UUID) ([]domain.Assignee, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	names, err := profiles.DisplayNames(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]domain.Assignee, len(ids))
	for i, id := range ids {
		name, ok := names[id]
		if !ok {
			return nil, fmt.Errorf("assignee %s has no profile", id)
		}
		out[i] = domain.Assignee{ID: id, DisplayName: name}
	}
	return out, nil
}

// readBack reads the work item id back as stored, in the transaction ctx
// carries: a write's answer. A work item not there after its write is an
// internal error, not a 404.
func readBack(ctx context.Context, issues IssueReader, id uuid.UUID) (domain.Issue, error) {
	i, found, err := issues.GetIssue(ctx, id)
	switch {
	case err != nil:
		return domain.Issue{}, err
	case !found:
		return domain.Issue{}, errors.New("work item " + id.String() + " is not there after its write")
	}
	return i, nil
}

// moment is a request's one moment as a Clock, every read of which
// answers it: the moment a write read once after its last lock, which it
// passes on so that all it does is at it, a triage's accept to the update
// core (updateLocked) and a write's answer to Answers.seenAt.
type moment time.Time

// Now answers the moment.
func (m moment) Now() time.Time { return time.Time(m) }
