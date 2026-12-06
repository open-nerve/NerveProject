// Package app holds the webhook module's use cases and the ports they need.
package app

import (
	"context"
	"time"
	"uuid"
)

// ForgetStore deletes a deleted workspace's webhooks (M8 P2b spec §2.7,
// R12).
type ForgetStore interface {
	// ForgetWorkspace soft-deletes the undeleted webhooks of the workspace
	// workspaceID at at by by, in the transaction the context carries.
	ForgetWorkspace(ctx context.Context, workspaceID uuid.UUID, at time.Time, by uuid.UUID) error
}
