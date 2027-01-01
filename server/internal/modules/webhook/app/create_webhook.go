package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewWebhook is a creation's body (createWebhook): its URL as given, the
// five kinds of events it takes and whether it is on, the contract's
// defaults in place of what it does not give (on, no kind).
type NewWebhook struct {
	URL                                         string
	Project, Issue, Cycle, Module, IssueComment bool
	Active                                      bool
}

// CreateWebhook creates a workspace's webhook (createWebhook).
type CreateWebhook struct{ d Deps }

// NewCreateWebhook returns the use case over d.
func NewCreateWebhook(d Deps) *CreateWebhook { return &CreateWebhook{d: d} }

// Execute creates the webhook n in the workspace slug names (M8 P2b spec
// §2.8, R3, R11), through its decision, its URL's check, its count and its
// locks (Deps.run): workspace.not_found for a workspace the caller cannot
// have, 403 for a role the rule refuses, then the URL's problems, a 422,
// then webhook.limit_reached for a workspace at its limit (M8 P2c spec
// R23), then its address refused or unresolved, a 422 too, all before any
// lock; under the workspace's lock, the limit again. Under that lock, at
// the moment read after it, the webhook is the caller's, its owner,
// created and last changed by him, its new secret sealed with its id under
// the sealer's key. A URL the workspace has on another undeleted webhook is
// webhook.url_taken, the store's. It answers the webhook and, this once,
// its secret.
func (u *CreateWebhook) Execute(ctx context.Context, slug string, n NewWebhook) (WithSecret, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return WithSecret{}, err
	}
	var out WithSecret
	err = u.d.run(ctx, actor, write{named: named{slug: slug}, creates: true, createdID: &out.ID, url: &n.URL}, func(ctx context.Context, h held) error {
		now, by := u.d.Clock.Now(), actor.UserID
		id := u.d.NewID()
		secret, sealed := u.d.newSecret(id)
		w := domain.Webhook{ID: id, WorkspaceID: h.workspaceID, URL: h.url, OwnerID: by,
			Project: n.Project, Issue: n.Issue, Cycle: n.Cycle, Module: n.Module, IssueComment: n.IssueComment, Active: n.Active,
			SecretKeyID: u.d.Sealer.KeyID(), CreatedAt: now, UpdatedAt: now, CreatedByID: &by, UpdatedByID: &by}
		if err := u.d.Store.InsertWebhook(ctx, w, sealed); err != nil {
			return err
		}
		out = WithSecret{View: u.d.view(w), Secret: secret}
		return nil
	})
	if err != nil {
		return WithSecret{}, err
	}
	return out, nil
}

// belowLimit refuses a creation in the workspace workspaceID, read in the
// transaction ctx carries, if any, when it has Deps.MaxPerWorkspace
// undeleted webhooks or more, those off among them (M8 P2c spec R23):
// domain.ErrLimitReached.
func (d Deps) belowLimit(ctx context.Context, workspaceID uuid.UUID) error {
	n, err := d.Store.CountWebhooks(ctx, workspaceID)
	switch {
	case err != nil:
		return err
	case n >= d.MaxPerWorkspace:
		return domain.ErrLimitReached
	}
	return nil
}
