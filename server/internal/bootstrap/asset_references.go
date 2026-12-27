package bootstrap

import (
	"context"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// imageReferrer is a module whose rows name image assets.
type imageReferrer struct {
	owner string
	purge.Referrer
}

// imageReferrers let go of the image assets the purge is about to delete, one
// module after another in their order, the global order of their rows' locks:
// the accounts, the workspaces, the projects. A test holds them to the
// database's foreign keys.
type imageReferrers []imageReferrer

func (p ports) imageReferrers() imageReferrers {
	return imageReferrers{
		{"identity", p.identity.ImageReferences},
		{"workspace", p.workspace.ImageReferences},
		{"project", p.project.ImageReferences},
	}
}

func (r imageReferrers) DetachAssetReferences(ctx context.Context, ids []uuid.UUID) error {
	for _, m := range r {
		if err := m.Detach(ctx, ids); err != nil {
			return fmt.Errorf("%s: %w", m.owner, err)
		}
	}
	return nil
}
