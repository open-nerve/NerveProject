package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type publishHeld struct {
	Draft domain.Draft
	Issue held
}

// publish enters the project gate without a connection, then holds W(S),
// the initially observed P(N), and D(U) in one transaction. It decides on the
// project, before the gate and under its lock, as every creation in it does
// (projectWrite).
func (l DraftLocks) publish(ctx context.Context, actor shared.Actor, id uuid.UUID, fn func(context.Context, publishHeld) error) error {
	before, err := l.read(ctx, actor, id)
	if err != nil {
		return err
	}
	if before.ProjectID == nil {
		return shared.Invalid(shared.FieldError{Field: "project_id", Code: shared.FieldRequired, Message: "is required"})
	}
	// Resource disappearance conceals the draft; authorization invisibility
	// retains create's project404.
	create := projectWrite{project: *before.ProjectID, action: domain.ActionCreate, gone: domain.ErrDraftNotFound, unseen: domain.ErrProjectNotFound}
	s, err := create.precheck(ctx, l.base, actor)
	if err != nil {
		return err
	}
	return l.base.within(ctx, s, func(ctx context.Context) error {
		if err := l.shareWorkspace(ctx, actor, before.WorkspaceID, &before); err != nil {
			return err
		}
		h, err := create.lockAndDecide(ctx, l.base, actor, s)
		if err != nil {
			return err
		}
		d, err := l.lockDraft(ctx, actor, before)
		if err != nil {
			return err
		}
		return nativeLocked(ctx, func(ctx context.Context) error { return fn(ctx, publishHeld{Draft: d, Issue: h}) })
	})
}
