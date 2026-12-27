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

// WorkspaceImageReference is a workspace and the logo it names, nil for none.
type WorkspaceImageReference struct {
	WorkspaceID uuid.UUID
	LogoAssetID *uuid.UUID
}

// ImageURL is a signed image, and when its URL ends.
type ImageURL = domain.ImageURL

// ImageReader signs the logos of the workspaces referred to, those that may
// be read, for viewer: what one viewer is shown expires together. viewer is
// the account the logos are shown to, or the invitation whose link shows one,
// which has no caller. It reads them in the transaction of ctx, which has read
// the references: a read's snapshot, or a write's, whose own changes it sees.
type ImageReader interface {
	ReadWorkspaceImages(ctx context.Context, viewer uuid.UUID, refs []WorkspaceImageReference) (map[uuid.UUID]ImageURL, error)
}

// MemberAvatarReference comes only from a workspace-authorized public profile.
type MemberAvatarReference struct {
	UserID  uuid.UUID
	AssetID *uuid.UUID
}

// MemberAvatarReader signs members' avatars as ImageReader does logos, for the
// account that reads of the members, not for theirs.
type MemberAvatarReader interface {
	ReadMemberAvatars(ctx context.Context, viewer uuid.UUID, refs []MemberAvatarReference) (map[uuid.UUID]ImageURL, error)
}
