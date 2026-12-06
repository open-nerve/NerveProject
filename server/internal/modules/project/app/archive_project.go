package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ArchiveProject archives a project, or unarchives it: POST
// /api/v0/projects/{project_id}/archive and /unarchive (M3 design 3.4,
// 3.19).
type ArchiveProjectDeps struct {
	Projects ProjectArchiver
	Locks    Locks
	Caller   CallerLock
	Images   ImageReader
	Tx       shared.TxManager
	Clock    Clock
	// Events publishes an archive in its transaction (M7 P3c spec 2.6), and
	// an unarchive (M8 P2a spec 2.6).
	Events shared.EventPublisher
}

type ArchiveProject struct {
	d       ArchiveProjectDeps
	archive bool
}

func NewArchiveProject(d ArchiveProjectDeps) *ArchiveProject {
	return &ArchiveProject{d: d, archive: true}
}
func NewUnarchiveProject(d ArchiveProjectDeps) *ArchiveProject { return &ArchiveProject{d: d} }

// Execute, in one transaction (M3 design 3.6): the caller's credential
// checked under its account's lock, the transaction's first, at a reading of
// the clock taken for that check alone; the project's locks (Locks: its
// workspace FOR SHARE, then the project FOR NO KEY UPDATE) and the decision
// on project.archive or project.unarchive; then the clock read once, after
// the locks: archived_at set to that moment, or cleared, by the caller at
// it. An archive is then published at that same moment, of the workspace
// the project's lock read (M7 P3c spec 2.6, R3), and so is an unarchive of
// an archived project (M8 P2a spec 2.6), each of whose failure fails it. An
// archived project archived again takes the new time, as Plane's does, and
// publishes it again; a project not archived unarchived is written as
// before and publishes nothing (M8 P2a spec R4). The answer is the project as
// stored, as the caller sees it.
func (u *ArchiveProject) Execute(ctx context.Context, id uuid.UUID) (domain.Project, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Project{}, err
	}
	action, kind := domain.ActionUnarchive, domain.EventUnarchived
	if u.archive {
		action, kind = domain.ActionArchive, domain.EventArchived
	}
	var stored domain.Project
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.LockCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		h, err := u.d.Locks.lockAndDecide(ctx, actor, write{project: id, action: action})
		if err != nil {
			return err
		}
		now := u.d.Clock.Now()
		if err := u.d.Projects.SetArchived(ctx, id, u.archive, actor.UserID, now); err != nil {
			return err
		}
		if u.archive || h.project.Archived {
			if err := u.d.Events.Publish(ctx, projectEvent(kind, h.project.WorkspaceID, id, actor.UserID, now)); err != nil {
				return err
			}
		}
		stored, err = answer(ctx, u.d.Projects, id, actor.UserID)
		if err != nil {
			return err
		}
		images, err := withProjectImages(ctx, u.d.Images, []domain.Project{stored})
		if err != nil {
			return err
		}
		stored = images[0]
		return nil
	})
	if err != nil {
		return domain.Project{}, err
	}
	return stored, nil
}

// projectEvent is the event kind of a write of the project id of workspace,
// which by made at at, the moment the write stamped (archived_at's for an
// archive): its creation, change, archive or unarchive (M8 P2a spec 2.6; M7 P3c
// spec 2.6, R3). Only a change carries changes, the fields it changes
// (domain.ProjectChanges); the others carry none (M8 P2a spec R3).
func projectEvent(kind string, workspace, id, by uuid.UUID, at time.Time, changes ...shared.Change) shared.Event {
	return shared.Event{ID: uuid.NewV7(), Type: kind, OccurredAt: at, WorkspaceID: workspace, ProjectID: id, ActorID: &by,
		Entity: shared.EntityRef{Kind: "project", ID: id}, Changes: changes}
}
