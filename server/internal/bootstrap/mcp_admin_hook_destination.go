package bootstrap

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func hasHookRight(q mcp.Query, right string) bool {
	return q.AllProjects && q.WorkspaceKeys[right] && slices.ContainsFunc(q.Catalog, func(t mcp.Tool) bool {
		for _, b := range t.Branches {
			if b.Right == right {
				return true
			}
		}
		return false
	})
}

func hookID(q mcp.Query, raw string) (uuid.UUID, bool) {
	parent, id, ok := q.Resolve("webhook", raw)
	return id, ok && parent == uuid.Nil() && id != uuid.Nil()
}

func (c composition) ValidateDestination(ctx context.Context, a identity.DelegatedAccess, d identity.DestinationInput) (identity.DestinationView, error) {
	q, err := c.toolQuery(a)
	if err != nil {
		return identity.DestinationView{}, err
	}
	right := "H." + d.Action
	if !hasHookRight(q, right) || !q.WorkspaceKeys[right+":destination_ref"] {
		return identity.DestinationView{}, shared.Forbidden()
	}
	in := webhook.AdminCommand{Action: d.Action, Workspace: q.Workspace, Slug: q.Slug}
	if d.Action == "update" {
		id, ok := hookID(q, d.Hook)
		if !ok {
			return identity.DestinationView{}, shared.Forbidden()
		}
		in.ID = id
	}
	e, err := c.live.webhook.AdmitDestination(ctx, in, d.URL)
	if err != nil {
		return identity.DestinationView{}, shared.Forbidden()
	}
	ref, expires := q.SealDestination(d.Action, in.ID, e.Target, e.URL)
	if ref == "" {
		return identity.DestinationView{}, shared.Forbidden()
	}
	return identity.DestinationView{Reference: ref, Domain: c.live.webhook.PublicDomain(e.URL), ExpiresAt: expires}, nil
}
