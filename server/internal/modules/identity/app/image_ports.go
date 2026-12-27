package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
)

// ProfileImageChanges are an account's two images as a change of it finds
// them, read under the account's lock, and as it leaves them: an image it does
// not change is the same in both.
type ProfileImageChanges struct {
	UserID                                             uuid.UUID
	AvatarCurrent, AvatarNext, CoverCurrent, CoverNext *uuid.UUID
}

// ImageBindings binds the images an account names to it, and lets go of those
// it no longer does, around the account's own write and in its transaction:
// the asset module's, over its rows.
type ImageBindings interface {
	// LockImageBindings locks the current and the next images' rows and
	// checks that the next ones may be bound. It answers the moment of the
	// whole change, read after the last lock.
	LockImageBindings(ctx context.Context, c ProfileImageChanges) (time.Time, error)
	// ApplyImageBindings writes the bindings of the same changes, after the
	// account's row, at the moment LockImageBindings answered.
	ApplyImageBindings(ctx context.Context, c ProfileImageChanges, at time.Time) error
}

// ProfileImageReference is an account and the images it names, nil for none.
type ProfileImageReference struct {
	UserID                           uuid.UUID
	AvatarAssetID, CoverImageAssetID *uuid.UUID
}

// ImageURL is a signed image, and when its URL ends.
type ImageURL = domain.ImageURL

// ImageReader signs the images of the accounts referred to, those that may be
// read, for viewer, the account they are shown to: what one viewer is shown
// expires together. It reads them in the transaction of ctx.
type ImageReader interface {
	ReadProfileImages(ctx context.Context, viewer uuid.UUID, refs []ProfileImageReference) (map[uuid.UUID]ImageURL, error)
}
