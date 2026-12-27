package workspace

import "github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"

// The values of the image ports of Deps, which bootstrap converts to and from
// the asset module's.
type (
	LogoImageChange         = app.LogoImageChange
	WorkspaceImageReference = app.WorkspaceImageReference
	MemberAvatarReference   = app.MemberAvatarReference
	ImageURL                = app.ImageURL
)
