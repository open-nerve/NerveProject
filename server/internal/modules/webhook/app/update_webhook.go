package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// UpdateWebhook changes a webhook by its id (updateWebhook).
type UpdateWebhook struct{ d Deps }

// NewUpdateWebhook returns the use case over d.
func NewUpdateWebhook(d Deps) *UpdateWebhook { return &UpdateWebhook{d: d} }

// Execute changes the webhook id by p, the body as given, its URL raw (M8
// P2b spec §2.8, R3, R5, R11), through its decision, its URL's check and
// its locks (Deps.run): webhook.not_found for a webhook the caller cannot
// have, 403 for a role the rule refuses, then the URL's problems, a 422,
// then its address refused or unresolved, a 422 too, all before any lock;
// a URL p gives is checked and admitted even when it is the webhook's.
// Under the locks, p, its URL normalized, applies to the webhook as the
// lock read it (domain.Webhook.Apply): a p that leaves it as it is, {}
// among them, writes nothing and takes nothing over, and answers it so; a
// change writes its columns, never the sealed secret or its key id
// (re-105 I4), the caller its owner from now on, last changed by him at
// the moment read after the locks. A URL the workspace has on another
// undeleted webhook is webhook.url_taken, the store's.
func (u *UpdateWebhook) Execute(ctx context.Context, id uuid.UUID, p domain.Patch) (View, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return View{}, err
	}
	var out View
	err = u.d.run(ctx, actor, write{named: named{id: &id}, url: p.URL}, func(ctx context.Context, h held) error {
		if p.URL != nil {
			p.URL = &h.url
		}
		next, changed := h.webhook.Apply(p, actor.UserID, u.d.Clock.Now())
		out = u.d.view(next)
		if !changed {
			return nil
		}
		return u.d.Store.UpdateWebhook(ctx, changeOf(next))
	})
	if err != nil {
		return View{}, err
	}
	return out, nil
}

// changeOf is what a change of w writes: its change's columns, none of its
// secret's.
func changeOf(w domain.Webhook) Change {
	return Change{ID: w.ID, URL: w.URL, Project: w.Project, Issue: w.Issue, Cycle: w.Cycle, Module: w.Module, IssueComment: w.IssueComment,
		Active: w.Active, DisabledReason: w.DisabledReason, ConsecutiveFailures: w.ConsecutiveFailures, FailingSince: w.FailingSince,
		OwnerID: w.OwnerID, UpdatedAt: w.UpdatedAt, UpdatedByID: w.UpdatedByID}
}
