package app

import (
	"context"
	"fmt"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

func (p *nativePlan) triage(ctx context.Context) error {
	s, u := p.step, p.u.TriageIntakeIssue
	t := domain.Triage{Status: map[string]domain.IntakeStatus{
		"T.accept": domain.IntakeAccepted, "T.decline": domain.IntakeDeclined, "T.snooze": domain.IntakeSnoozed,
		"T.unsnooze": domain.IntakePending, "T.duplicate": domain.IntakeDuplicate,
	}[s.Right], DuplicateToID: present(s.Resource)}
	if s.Text != "" {
		until, err := time.Parse(time.RFC3339Nano, s.Text)
		if err != nil {
			return invalidNative("until")
		}
		t.SnoozedTill = &until
	}
	if err := domain.CheckTriage(t); err != nil {
		return err
	}
	now := u.d.Clock.Now()
	from, err := p.h.issue.Intake.Transition(t.Status, now)
	if err != nil {
		return err
	}
	if _, err := u.checked(ctx, p.actor.UserID, p.h, t, now); err != nil {
		return err
	}
	apply, _, err := u.acceptance(ctx, p.h, t)
	if err != nil {
		return err
	}
	if apply != nil {
		p.DefaultState, p.State = true, *apply.StateID
	}
	if t.DuplicateToID != nil {
		target, _, err := u.d.Locks.see(ctx, p.actor, *t.DuplicateToID, domain.ActionRead)
		if err != nil {
			return err
		}
		p.RelatedKey = fmt.Sprintf("%s-%d", p.h.project.Identifier, target.SequenceID)
		p.facts = append(p.facts, target.IssueSummary)
		p.rows = append(p.rows, target.ID)
	}
	p.Fields = []string{"intake", string(from), string(t.Status)}
	p.invoke = func(ctx context.Context) error { _, err := u.Execute(ctx, s.Issue, t); return err }
	return nil
}

// The first inspection checks the original revision and projects only the
// native acceptance's state change. Apply requires the committed revision
// of that exact preceding step. Never accept a pre-existing terminal issue.
func (p *nativePlan) afterAccept(ctx context.Context) error {
	s, i := p.step, p.h.issue
	if err := p.h.refuseArchived(); err != nil {
		return err
	}
	if s.Expected == "" {
		if err := i.Intake.CheckOpen(); err != nil {
			return err
		}
		accept, _, err := p.u.TriageIntakeIssue.acceptance(ctx, p.h, domain.Triage{Status: domain.IntakeAccepted})
		if err != nil {
			return err
		}
		i.StateID = *accept.StateID
		i.Intake = &domain.IntakeFacts{Status: domain.IntakeAccepted}
		p.h.issue = i
	} else if i.Intake.Status != domain.IntakeAccepted || s.Revision != revision(i.UpdatedAt) {
		return invalidNative("revision")
	}
	// Changes to these audit columns are an expected effect of acceptance.
	// The preceding receipt binds them during both lock-time checks.
	snap := i.IssueSummary
	snap.UpdatedAt, snap.UpdatedByID, snap.CompletedAt = time.Time{}, nil, nil
	p.facts = append(p.facts, snap)
	return p.update(ctx)
}
