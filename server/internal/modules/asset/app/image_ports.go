package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type ImageBindingHost struct {
	ApplicantID            uuid.UUID
	WorkspaceID, ProjectID uuid.UUID
	NewProject             bool
}
type ImageChange struct {
	Field             string
	Purpose           domain.Purpose
	CurrentID, NextID *uuid.UUID
}
type ImageBindingRequest struct {
	Host    ImageBindingHost
	Changes []ImageChange
}
type ImageBindings interface {
	LockImageBindings(context.Context, ImageBindingRequest) (time.Time, error)
	ApplyImageBindings(context.Context, ImageBindingRequest, time.Time) error
}

// ImageBindingWrite changes no applicant, object metadata or existing parent.
// Only a new_project preparation gains its newly inserted project parent.
type ImageBindingWrite struct {
	AssetID, ProjectID, By uuid.UUID
	Revision               int64
	At                     time.Time
}
type ImageBindingWriter interface {
	BindImage(context.Context, ImageBindingWrite) (domain.Asset, error)
}

type ImageReference struct {
	AssetID                        uuid.UUID
	Purpose                        domain.Purpose
	UserID, WorkspaceID, ProjectID uuid.UUID
}
type ImageURL struct {
	URL       string
	ExpiresAt time.Time
}

// ImageReader signs the images bound to the owners referred to, those of them
// that may be read, for viewer, by whose id their URLs expire
// (contentExpiry): the account they are shown to, or, where there is none, the
// invitation whose link shows them. It reads their rows in the transaction of
// ctx, without a lock: in a read's snapshot, as its other facts are; in a
// write's, with what the write has bound.
type ImageReader interface {
	ReadBoundImages(ctx context.Context, viewer uuid.UUID, references []ImageReference) (map[uuid.UUID]ImageURL, error)
}
