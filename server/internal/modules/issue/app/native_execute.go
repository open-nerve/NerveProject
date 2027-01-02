package app

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Only a native Apply can install this private transaction participant.
// The original command owns precheck, gates, transaction, locks and writes.
type nativeKey struct{}
type nativeCall struct {
	before    *nativePlan
	hooks     NativeHooks
	receipt   NativeReceipt
	committed bool
}

func (u *NativeCommands) Apply(ctx context.Context, s NativeStep, res NativeResources, hooks NativeHooks) (NativeReceipt, error) {
	if hooks.Protect == nil || hooks.Receipt == nil || s.Expected == "" || ctx.Value(nativeKey{}) != nil {
		return NativeReceipt{}, shared.ErrNotVisible
	}
	plan, err := u.inspect(ctx, s, res)
	if err != nil {
		return NativeReceipt{}, err
	}
	if plan.Stamp != s.Expected {
		return NativeReceipt{}, invalidNative("revision")
	}
	call := &nativeCall{before: plan, hooks: hooks}
	err = plan.invoke(context.WithValue(ctx, nativeKey{}, call))
	if err != nil {
		return NativeReceipt{}, err
	}
	if !call.committed {
		return NativeReceipt{}, shared.ErrNotVisible
	}
	return call.receipt, nil
}

// nativeLocked is called by Locks.run and Locks.share after the business
// lock. Ordinary native calls pass straight through. Prelock any additional
// rows used by this step before taking delegated permission and lease locks.
func nativeLocked(ctx context.Context, write func(context.Context) error) error {
	call, ok := ctx.Value(nativeKey{}).(*nativeCall)
	if !ok {
		return write(ctx)
	}
	p := call.before
	if call.committed || receiptIn(ctx) != nil {
		return shared.ErrNotVisible
	}
	if len(p.rows) > 0 {
		if err := p.u.Rows.LockNativeIssues(ctx, p.rows); err != nil {
			return err
		}
	}
	if p.step.Right == "W.delete" || p.step.Right == "W.delete_intake" {
		if _, err := p.u.Rows.LockIssueRelationRows(ctx, IssueDeletion{ProjectID: p.step.Project, IssueIDs: p.rows}); err != nil {
			return err
		}
	}
	if p.hasFiles() {
		if _, err := p.fileEffects(ctx, true); err != nil {
			return err
		}
	}
	if p.extraLock != nil {
		if err := p.extraLock(ctx); err != nil {
			return err
		}
	}
	// Changes while queued at the gate cannot add unprotected dependencies.
	first, err := p.recheck(ctx)
	if err != nil {
		return err
	}
	if err := call.hooks.Protect(ctx, first.NativeImpact); err != nil {
		return err
	}
	current, err := p.recheck(ctx)
	if err != nil {
		return err
	}
	s := current.step
	r := NativeReceipt{Issue: s.Issue, Project: s.Project, Resource: s.Resource, Fields: current.Fields,
		Targets: current.Targets, Unchanged: current.Unchanged, Sequence: current.h.issue.SequenceID, Revision: current.Revision}
	if err := write(context.WithValue(ctx, receiptKey{}, &r)); err != nil {
		return err
	}
	r.Bindings += current.bindings
	r.Changed = r.Changed || r.Events+r.Subscriptions+r.Bindings+r.Versions > 0
	if s.Right == "D.subscribe" || s.Right == "D.unsubscribe" {
		// No exclusive project lock here. The SQL row count settles the race.
		r.Changed = r.Subscriptions != 0
	} else if r.Changed != current.Changed {
		return invalidNative("revision")
	}
	if err := current.readRevision(ctx, &r); err != nil {
		return err
	}
	if err := call.hooks.Receipt(ctx, r); err != nil {
		return err
	}
	call.receipt, call.committed = r, true
	return nil
}

func (p *nativePlan) recheck(ctx context.Context) (*nativePlan, error) {
	current, err := p.u.prepare(ctx, p.step, p.resources)
	if err != nil {
		return nil, err
	}
	if current.Stamp != p.step.Expected || !slices.Equal(p.rows, current.rows) {
		return nil, invalidNative("revision")
	}
	return current, nil
}

func (p *nativePlan) readRevision(ctx context.Context, r *NativeReceipt) error {
	switch p.step.Right {
	case "B.create", "B.update":
		if r.Resource == uuid.Nil() || r.Revision == "" {
			return shared.ErrNotVisible
		}
		return nil
	case "B.delete":
		r.Revision = ""
		return nil
	case "B.publish":
		r.Resource = uuid.Nil()
	}
	if r.Issue == uuid.Nil() {
		return shared.ErrNotVisible
	}
	switch p.step.Right {
	case "W.delete", "W.delete_intake", "D.delete", "W.delete_link":
		r.Revision = ""
		return nil
	case "D.add", "D.edit":
		comment, found, err := p.u.UpdateIssueComment.d.Comments.GetComment(ctx, r.Resource)
		if err != nil {
			return err
		}
		if !found || comment.IssueID != r.Issue {
			return domain.ErrCommentNotFound
		}
		r.Revision = revision(comment.UpdatedAt)
		return nil
	default:
		item, _, err := p.u.UpdateIssue.d.Locks.see(ctx, p.actor, r.Issue, domain.ActionRead)
		if err != nil {
			return err
		}
		if item.ProjectID != r.Project {
			return shared.ErrNotVisible
		}
		r.Sequence, r.Revision = item.SequenceID, revision(item.UpdatedAt)
		return nil
	}
}
