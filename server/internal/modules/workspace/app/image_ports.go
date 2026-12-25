package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
)

// LogoImageChange is the owner-verified current and final reference.
type LogoImageChange struct {
	ActorID, WorkspaceID uuid.UUID
	Current, Next        *uuid.UUID
}

// ImageBindings runs inside the owner's transaction after its authorization
// and workspace lock. Both steps use the same request and last-lock time.
type ImageBindings interface {
	LockImageBindings(context.Context, LogoImageChange) (time.Time, error)
	ApplyImageBindings(context.Context, LogoImageChange, time.Time) error
}

type WorkspaceImageReference struct {
	WorkspaceID uuid.UUID
	LogoAssetID *uuid.UUID
}

type ImageURL = domain.ImageURL

// ImageReader signs the logos of the workspaces referred to, those that may
// be read. It reads them in the transaction of ctx, which has read the
// references: a read's snapshot, or a write's, whose own changes it sees.
type ImageReader interface {
	ReadWorkspaceImages(context.Context, []WorkspaceImageReference) (map[uuid.UUID]ImageURL, error)
}

// MemberAvatarReference comes only from a workspace-authorized public profile.
type MemberAvatarReference struct {
	UserID  uuid.UUID
	AssetID *uuid.UUID
}

// MemberAvatarReader signs members' avatars as ImageReader does logos.
type MemberAvatarReader interface {
	ReadMemberAvatars(context.Context, []MemberAvatarReference) (map[uuid.UUID]ImageURL, error)
}
