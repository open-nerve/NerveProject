package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ListWebhooks lists a workspace's webhooks (listWebhooks).
type ListWebhooks struct{ d Deps }

// NewListWebhooks returns the use case over d.
func NewListWebhooks(d Deps) *ListWebhooks { return &ListWebhooks{d: d} }

// Execute lists the undeleted webhooks of the workspace slug names, the
// newest first, each with whether its secret is available, and none with
// a secret (M8 P2b spec §2.8): in one read-only snapshot transaction, the
// workspace read without a lock and webhook.read decided on it (Deps.read).
// A workspace that is not there, deleted, or that the caller does not see
// is workspace.not_found; a role the rule refuses is the Authorizer's
// shared.Forbidden.
func (u *ListWebhooks) Execute(ctx context.Context, slug string) ([]View, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	var out []View
	err = u.d.read(ctx, actor, named{slug: slug}, func(ctx context.Context, h held) error {
		webhooks, err := u.d.Store.ListWebhooks(ctx, h.workspaceID)
		if err != nil {
			return err
		}
		out = make([]View, 0, len(webhooks))
		for _, w := range webhooks {
			out = append(out, u.d.view(w))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}
