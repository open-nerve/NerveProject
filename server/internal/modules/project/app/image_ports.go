package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type CoverImageChange struct {
	ActorID, WorkspaceID, ProjectID uuid.UUID
	NewProject                      bool
	Current, Next                   *uuid.UUID
}

type ImageBindings interface {
	LockImageBindings(context.Context, CoverImageChange) (time.Time, error)
	ApplyImageBindings(context.Context, CoverImageChange, time.Time) error
}

type CallerLock interface {
	LockCaller(context.Context, shared.Actor, time.Time) error
}

// CallerCheck is CallerLock's check of the caller's credential without the
// lock: what a read that hands out signed URLs asks in its snapshot.
type CallerCheck interface {
	CheckCaller(context.Context, shared.Actor, time.Time) error
}

// ImageGate shares the composition's project gate with issue and asset.
// UpdateProject enters it after its visibility check, before its transaction.
type ImageGate interface {
	Enter(context.Context, ...uuid.UUID) (func(), error)
}

type ProjectImageReference struct {
	WorkspaceID, ProjectID uuid.UUID
	CoverImageAssetID      *uuid.UUID
}
type ImageURL = domain.ImageURL

// ImageReader signs the covers of the projects referred to, those that may be
// read, for viewer, the account they are shown to: what one viewer is shown
// expires together. It reads them in the transaction of ctx, which has read
// the references: a read's snapshot, or a write's, whose own changes it sees.
type ImageReader interface {
	ReadProjectImages(ctx context.Context, viewer uuid.UUID, refs []ProjectImageReference) (map[uuid.UUID]ImageURL, error)
}
