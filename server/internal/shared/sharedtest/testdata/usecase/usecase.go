// Package usecase is what TestWantNone reads: a use case
// over ports, and their fakes in its test file.
package usecase

import "context"

type gate interface {
	Enter(ctx context.Context) error
}

type clock interface{ Now() int }

type authorizer interface {
	Authorize(ctx context.Context) error
}

type tx interface {
	WithinTx(ctx context.Context, fn func(ctx context.Context) error) error
}

type rows interface {
	LockMany(ctx context.Context) error
	Renamed(ctx context.Context) error
	Silent(ctx context.Context) error
}

func use(ctx context.Context, g gate, c clock, a authorizer, t tx, r rows) error {
	c.Now()
	if err := a.Authorize(ctx); err != nil {
		return err
	}
	if err := g.Enter(ctx); err != nil {
		return err
	}
	return t.WithinTx(ctx, func(ctx context.Context) error {
		_ = r.LockMany(ctx)
		_ = r.Renamed(ctx)
		return r.Silent(ctx)
	})
}
