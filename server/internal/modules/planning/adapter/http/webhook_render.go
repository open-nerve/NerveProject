package httpadapter

import (
	"context"
	"encoding/json"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WebhookRenderUseCase is app.WebhookRender.
type WebhookRenderUseCase interface {
	Cycle(ctx context.Context, reader, id uuid.UUID) (app.RenderedCycle, error)
	Module(ctx context.Context, reader, id uuid.UUID) (app.RenderedModule, error)
}

// WebhookRenderer is the module's render port of a webhook delivery (M8 P2c
// spec 2.9): app.WebhookRender's answer as shared.Rendering, the data of a
// visible one in its contract shape, read in the transaction ctx carries.
type WebhookRenderer struct{ uc WebhookRenderUseCase }

// NewWebhookRenderer returns the port over uc.
func NewWebhookRenderer(uc WebhookRenderUseCase) WebhookRenderer { return WebhookRenderer{uc: uc} }

// RenderCycle renders the cycle id for reader: a visible one's data is
// Cycle, as getCycle answers it (cycle), which nothing of the reader's is
// in (M8 design 3.2); a gone one's project is its project.
func (w WebhookRenderer) RenderCycle(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	r, err := w.uc.Cycle(ctx, reader, id)
	if err != nil || r.Seen != shared.RenderVisible {
		return shared.Rendering{Seen: r.Seen, ProjectID: r.ProjectID}, err
	}
	return rendered(cycle(r.Cycle))
}

// RenderModule renders the module id for reader: a visible one's data is
// Module, as getModule answers it (module); a gone one's project is its
// project.
func (w WebhookRenderer) RenderModule(ctx context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	r, err := w.uc.Module(ctx, reader, id)
	if err != nil || r.Seen != shared.RenderVisible {
		return shared.Rendering{Seen: r.Seen, ProjectID: r.ProjectID}, err
	}
	return rendered(module(r.Module))
}

// rendered is the visible rendering whose data is v.
func rendered(v any) (shared.Rendering, error) {
	data, err := json.Marshal(v)
	if err != nil {
		return shared.Rendering{Seen: shared.RenderVisible}, fmt.Errorf("marshal a webhook's data: %w", err)
	}
	return shared.Rendering{Seen: shared.RenderVisible, JSON: data}, nil
}
