package app

import (
	"context"
	"uuid"
)

// LifecycleHooks belongs to the delegating adapter. The existing transaction
// owns both the native mutation and its receipt. REST and CLI omit the hooks.
type LifecycleHooks struct {
	Before func(context.Context, uuid.UUID) error
	After  func(context.Context, uuid.UUID) error
}

func (h LifecycleHooks) before(ctx context.Context, id uuid.UUID) error {
	if h.Before == nil {
		return nil
	}
	return h.Before(ctx, id)
}
func (h LifecycleHooks) after(ctx context.Context, id uuid.UUID) error {
	if h.After == nil {
		return nil
	}
	return h.After(ctx, id)
}
