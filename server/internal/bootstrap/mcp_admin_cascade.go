package bootstrap

import (
	"context"
	"uuid"
)

// Native commands protect the parent before the second read. Keep
// membership, planning and private dependents out of both public receipts
// and approval text. The digest only detects a change of deletion scope.
func (c composition) cascadeStamp(ctx context.Context, ws uuid.UUID, ids []uuid.UUID, whole bool) (string, error) {
	var facts []string
	for _, read := range []func(context.Context, []uuid.UUID) (string, error){c.project.DeletionScopeStamp, c.planning.DeletionScopeStamp} {
		stamp, err := read(ctx, ids)
		if err != nil {
			return "", err
		}
		facts = append(facts, stamp)
	}
	var root uuid.UUID
	if whole {
		root = ws
		for _, read := range []func(context.Context, uuid.UUID) (string, error){c.workspace.DeletionScopeStamp, c.webhook.DeletionScopeStamp} {
			stamp, err := read(ctx, ws)
			if err != nil {
				return "", err
			}
			facts = append(facts, stamp)
		}
	}
	notifications, err := c.notification.DeletionScopeStamp(ctx, ws, ids)
	if err != nil {
		return "", err
	}
	views, err := c.navigation.DeletionScopeStamp(ctx, ids, root)
	if err != nil {
		return "", err
	}
	return projectStamp(facts, notifications, views), nil
}
