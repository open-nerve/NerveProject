package issue

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

type (
	NativeStep      = app.NativeStep
	NativeImpact    = app.NativeImpact
	NativeReceipt   = app.NativeReceipt
	NativeHooks     = app.NativeHooks
	NativeResources = app.NativeResources
	NativeFile      = app.NativeFile
	NativeFileQuery = app.NativeFileQuery
)

func (m *Module) Inspect(ctx context.Context, s NativeStep, res NativeResources) (NativeImpact, error) {
	return m.native.Inspect(ctx, s, res)
}
func (m *Module) Apply(ctx context.Context, s NativeStep, res NativeResources, hooks NativeHooks) (NativeReceipt, error) {
	return m.native.Apply(ctx, s, res, hooks)
}
