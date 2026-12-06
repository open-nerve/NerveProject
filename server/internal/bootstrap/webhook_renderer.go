package bootstrap

import (
	"context"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// webhookRenderer is the render ports of issue, planning and project as
// webhook's Renderer (M8 P2c spec §2.9, §2.10, R6, re-106 m9): it gives a
// delivery's resource to its module's port by its kind, as the reader, in
// the transaction the context carries, and converts nothing, the ports
// answering shared.Rendering. A kind none renders is an error.
type webhookRenderer struct {
	issues   issue.WebhookRenderer
	plans    planning.WebhookRenderer
	projects project.WebhookRenderer
}

func (r webhookRenderer) Render(ctx context.Context, reader uuid.UUID, res webhookdomain.Resource) (shared.Rendering, error) {
	switch res.Kind {
	case webhookdomain.KindIssue:
		return r.issues.RenderIssue(ctx, reader, res.ID)
	case webhookdomain.KindIssueComment:
		return r.issues.RenderComment(ctx, reader, res.ID)
	case webhookdomain.KindCycle:
		return r.plans.RenderCycle(ctx, reader, res.ID)
	case webhookdomain.KindModule:
		return r.plans.RenderModule(ctx, reader, res.ID)
	case webhookdomain.KindProject:
		return r.projects.RenderProject(ctx, reader, res.ID)
	}
	return shared.Rendering{}, fmt.Errorf("webhook: no render port for a resource of kind %q", res.Kind)
}
