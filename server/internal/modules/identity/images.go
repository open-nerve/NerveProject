package identity

import "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"

// The values of the image ports of Deps, which bootstrap converts to and from
// the asset module's.
type (
	ProfileImageChanges   = app.ProfileImageChanges
	ProfileImageReference = app.ProfileImageReference
	ImageURL              = app.ImageURL
)
