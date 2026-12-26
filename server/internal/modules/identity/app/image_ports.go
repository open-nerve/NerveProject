package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
)

// Both fields are collected from the locked account before any asset lock.
type ProfileImageChanges struct {
	UserID                                             uuid.UUID
	AvatarCurrent, AvatarNext, CoverCurrent, CoverNext *uuid.UUID
}
type ImageBindings interface {
	LockImageBindings(context.Context, ProfileImageChanges) (time.Time, error)
	ApplyImageBindings(context.Context, ProfileImageChanges, time.Time) error
}
type ProfileImageReference struct {
	UserID                           uuid.UUID
	AvatarAssetID, CoverImageAssetID *uuid.UUID
}
type ImageURL = domain.ImageURL

// ImageReader signs the images of the accounts referred to, those that may be
// read, for viewer, the account they are shown to: what one viewer is shown
// expires together. It reads them in the transaction of ctx.
type ImageReader interface {
	ReadProfileImages(ctx context.Context, viewer uuid.UUID, refs []ProfileImageReference) (map[uuid.UUID]ImageURL, error)
}
