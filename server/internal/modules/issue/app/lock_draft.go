package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DraftLocks composes Locks' decisions, transaction and, for a publication,
// lock on a project. Personal saves hold W(S), sorted P(S), then D(U), without
// entering an issue write gate (run); a publication W(S), P(N), then D(U),
// inside its project's (publish).
type DraftLocks struct {
	base       Locks
	workspaces WorkspaceSharer
	projects   DraftProjects
	drafts     DraftReader
}

func NewDraftLocks(base Locks, w WorkspaceSharer, p DraftProjects, d DraftReader) DraftLocks {
	return DraftLocks{base: base, workspaces: w, projects: p, drafts: d}
}

type draftWrite struct {
	WorkspaceID uuid.UUID
	DraftID     *uuid.UUID
	SetProject  bool
	ProjectID   *uuid.UUID
}
type draftHeld struct {
	Draft     *domain.Draft
	ProjectID *uuid.UUID
}

func (l DraftLocks) seeWorkspace(ctx context.Context, actor shared.Actor, wid uuid.UUID) error {
	return l.base.seeWorkspace(ctx, actor, domain.ActionDraftWrite, wid)
}

// resource checks only existence. In particular the W-lock recheck must reveal
// a committed deletion before a demotion, without inspecting owner or chasing
// the current project's lock before workspace authorization.
func (l DraftLocks) resource(ctx context.Context, id uuid.UUID) (domain.Draft, error) {
	d, found, err := l.drafts.GetDraft(ctx, id)
	if err != nil {
		return domain.Draft{}, err
	}
	if !found {
		return domain.Draft{}, domain.ErrDraftNotFound
	}
	if d.ProjectID != nil {
		in, err := l.base.inWorkspace(ctx, *d.ProjectID, d.WorkspaceID)
		if err != nil {
			return domain.Draft{}, err
		}
		if !in {
			return domain.Draft{}, domain.ErrDraftNotFound
		}
	}
	return d, nil
}
func (l DraftLocks) read(ctx context.Context, actor shared.Actor, id uuid.UUID) (domain.Draft, error) {
	d, err := l.resource(ctx, id)
	if err != nil {
		return domain.Draft{}, err
	}
	if err = l.seeWorkspace(ctx, actor, d.WorkspaceID); err != nil {
		if errors.Is(err, domain.ErrWorkspaceNotFound) {
			err = domain.ErrDraftNotFound
		}
		return domain.Draft{}, err
	}
	if d.CreatedByID != actor.UserID {
		return domain.Draft{}, domain.ErrDraftNotFound
	}
	return d, nil
}

// readProject is the project module's action, which decides whose project a
// draft may name. bootstrap's TestEveryActionNamedHasARule reads it here, and
// fails when the module renames it.
const readProject shared.Action = "project.read"

func (l DraftLocks) allowProject(ctx context.Context, actor shared.Actor, wid, pid uuid.UUID) error {
	_, err := l.base.authorize(ctx, actor, readProject, shared.Target{WorkspaceID: wid, ProjectID: pid}, draftProjectInvalid())
	var e *shared.Error
	if errors.As(err, &e) && e.Kind == shared.KindForbidden {
		return draftProjectInvalid()
	}
	return err
}
func draftProjectInvalid() error {
	return shared.Invalid(shared.FieldError{Field: "project_id", Code: shared.FieldNotAllowed, Message: "must name an undeleted project you can see in this workspace"})
}
func sameDraftProject(a, b *uuid.UUID) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}

// names is the project the write puts the draft in, nil when it leaves the
// draft's as it is, or gives it none.
func (w draftWrite) names() *uuid.UUID {
	if !w.SetProject {
		return nil
	}
	return w.ProjectID
}

// draftScope is what a personal save's precheck lets through to its locks:
// the workspace; the draft as read, nil for a new one; and the projects it
// shares, in ascending id order, each once: the draft's, and the one the
// write names.
type draftScope struct {
	workspace uuid.UUID
	before    *domain.Draft
	projects  []uuid.UUID
}

// run takes w's precheck, before any lock and outside any transaction; then,
// in one transaction and without a place in a write gate, w's locks, each
// thing decided again under them, and fn with what they hold. A refusal of
// either is its answer, and fn does not run.
func (l DraftLocks) run(ctx context.Context, actor shared.Actor, w draftWrite, fn func(context.Context, draftHeld) error) error {
	s, err := l.precheck(ctx, actor, w)
	if err != nil {
		return err
	}
	return l.base.tx.WithinTx(ctx, func(ctx context.Context) error {
		h, err := l.lockAndDecide(ctx, actor, w, s)
		if err != nil {
			return err
		}
		return nativeLocked(ctx, func(ctx context.Context) error { return fn(ctx, h) })
	})
}

// precheck reads the draft w names as its creator sees it (read), or, for a
// new one, decides on the workspace; then the project w names is to be one
// of the workspace that the caller sees, or it is the draft's 422.
func (l DraftLocks) precheck(ctx context.Context, actor shared.Actor, w draftWrite) (draftScope, error) {
	s := draftScope{workspace: w.WorkspaceID}
	if w.DraftID != nil {
		d, err := l.read(ctx, actor, *w.DraftID)
		if err != nil {
			return draftScope{}, err
		}
		s.workspace, s.before = d.WorkspaceID, &d
		if d.ProjectID != nil {
			s.projects = append(s.projects, *d.ProjectID)
		}
	} else if err := l.seeWorkspace(ctx, actor, w.WorkspaceID); err != nil {
		return draftScope{}, err
	}
	if id := w.names(); id != nil {
		in, err := l.base.inWorkspace(ctx, *id, s.workspace)
		if err != nil {
			return draftScope{}, err
		}
		if !in {
			return draftScope{}, draftProjectInvalid()
		}
		if err := l.allowProject(ctx, actor, s.workspace, *id); err != nil {
			return draftScope{}, err
		}
		s.projects = append(s.projects, *id)
	}
	s.projects = ascending(s.projects)
	return s, nil
}

// lockAndDecide takes w's locks in their one order, the workspace, s's
// projects, the draft, and decides again what the precheck did, under them:
// the draft's own project is to be there still, and so is the one w names,
// which the caller is to see.
func (l DraftLocks) lockAndDecide(ctx context.Context, actor shared.Actor, w draftWrite, s draftScope) (draftHeld, error) {
	if err := l.shareWorkspace(ctx, actor, s.workspace, s.before); err != nil {
		return draftHeld{}, err
	}
	var workspaceOf map[uuid.UUID]uuid.UUID
	if len(s.projects) > 0 {
		var err error
		if workspaceOf, err = l.projects.ShareMany(ctx, s.projects); err != nil {
			return draftHeld{}, err
		}
	}
	h := draftHeld{ProjectID: w.ProjectID}
	if s.before != nil {
		if id := s.before.ProjectID; id != nil && workspaceOf[*id] != s.workspace {
			return draftHeld{}, domain.ErrDraftNotFound
		}
		d, err := l.lockDraft(ctx, actor, *s.before)
		if err != nil {
			return draftHeld{}, err
		}
		h.Draft = &d
		if !w.SetProject {
			h.ProjectID = d.ProjectID
		}
	}
	if id := w.names(); id != nil {
		if workspaceOf[*id] != s.workspace {
			return draftHeld{}, draftProjectInvalid()
		}
		if err := l.allowProject(ctx, actor, s.workspace, *id); err != nil {
			return draftHeld{}, err
		}
	}
	return h, nil
}

// shareWorkspace shares the workspace wid's row, and decides on it again
// under it; for a write on a draft, before, that draft is to be there still,
// before the decision (resource), and a workspace not there is the draft's
// 404, which the caller named.
func (l DraftLocks) shareWorkspace(ctx context.Context, actor shared.Actor, wid uuid.UUID, before *domain.Draft) error {
	missing := domain.ErrWorkspaceNotFound
	if before != nil {
		missing = domain.ErrDraftNotFound
	}
	found, err := l.workspaces.ShareWorkspaceByID(ctx, wid)
	switch {
	case err != nil:
		return err
	case !found:
		return missing
	}
	if before != nil {
		if _, err := l.resource(ctx, before.ID); err != nil {
			return err
		}
	}
	err = l.seeWorkspace(ctx, actor, wid)
	if errors.Is(err, domain.ErrWorkspaceNotFound) {
		return missing
	}
	return err
}

// lockDraft locks the draft's row, the last lock, and reads it again: before
// as it was, its owner's. One whose project another write changed meanwhile
// is a conflict, never a reason to lock a second project under the draft.
func (l DraftLocks) lockDraft(ctx context.Context, actor shared.Actor, before domain.Draft) (domain.Draft, error) {
	d, found, err := l.drafts.LockDraft(ctx, before.ID)
	switch {
	case err != nil:
		return domain.Draft{}, err
	case !found || d.WorkspaceID != before.WorkspaceID || d.CreatedByID != actor.UserID:
		return domain.Draft{}, domain.ErrDraftNotFound
	case !sameDraftProject(before.ProjectID, d.ProjectID):
		return domain.Draft{}, domain.ErrDraftChanged
	}
	return d, nil
}
