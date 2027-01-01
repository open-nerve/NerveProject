package shared

import "context"

type delegatedChangeKey struct{}

// WithDelegatedChange attaches the transaction-local protection step for one
// delegated command. Its owner checks that the native path ran the step once
// before it can record a receipt and commit the outer transaction.
func WithDelegatedChange(ctx context.Context, protect func(context.Context) error) context.Context {
	return context.WithValue(ctx, delegatedChangeKey{}, protect)
}

// ProtectDelegatedChange runs after native locks and before the first effect.
// Ordinary writes do not install a callback.
func ProtectDelegatedChange(ctx context.Context) error {
	protect, ok := ctx.Value(delegatedChangeKey{}).(func(context.Context) error)
	if !ok {
		return nil
	}
	if protect == nil {
		return ErrNotVisible
	}
	return protect(ctx)
}

// DelegatedChange reports whether the write needs to serialize a
// read-modify-write against native partial updates.
func DelegatedChange(ctx context.Context) bool { return ctx.Value(delegatedChangeKey{}) != nil }
