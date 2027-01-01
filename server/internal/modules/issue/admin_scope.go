package issue

import (
	"context"
	"uuid"
)

// ScopeRevision fingerprints only rows affected by the native deletion.
// live is the workspace's full undeleted project directory, read in the
// current snapshot. A nil project also includes unplaced drafts in the
// fingerprint. Only the count of visible work items leaves this port.
func (p Provided) ScopeRevision(ctx context.Context, workspace, project uuid.UUID, live ...uuid.UUID) (string, int, error) {
	return p.store.ScopeRevision(ctx, workspace, project, live)
}
