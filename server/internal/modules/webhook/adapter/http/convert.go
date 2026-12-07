package httpadapter

import (
	"time"

	"github.com/oapi-codegen/nullable"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// newWebhook is b as the use case takes it, its URL as given and unchecked
// (M8 P2b spec §2.10): each kind it leaves out false and is_active left out
// true, the contract's defaults (WebhookCreate), Plane's.
func newWebhook(b gen.WebhookCreate) app.NewWebhook {
	return app.NewWebhook{URL: b.URL, Project: given(b.Project, false), Issue: given(b.Issue, false), Cycle: given(b.Cycle, false),
		Module: given(b.Module, false), IssueComment: given(b.IssueComment, false), Active: given(b.IsActive, true)}
}

// patchOf is b as the use case takes it, its URL as given and unchecked:
// each field it gives, each it leaves out nil, which keeps the webhook's.
func patchOf(b gen.WebhookUpdate) domain.Patch {
	return domain.Patch{URL: b.URL, Project: b.Project, Issue: b.Issue, Cycle: b.Cycle, Module: b.Module, IssueComment: b.IssueComment,
		Active: b.IsActive}
}

// webhookOf is v as the API shows it: no secret, which a read never
// answers (M8 P2b spec R15).
func webhookOf(v app.View) gen.Webhook {
	w := v.Webhook
	return gen.Webhook{ID: w.ID, WorkspaceID: w.WorkspaceID, URL: w.URL, OwnerID: w.OwnerID, Project: w.Project, Issue: w.Issue,
		Cycle: w.Cycle, Module: w.Module, IssueComment: w.IssueComment, IsActive: w.Active, DisabledReason: reasonOf(w.DisabledReason),
		ConsecutiveFailures: w.ConsecutiveFailures, FailingSince: sinceOf(w.FailingSince), SecretAvailable: v.SecretAvailable,
		CreatedAt: w.CreatedAt, UpdatedAt: w.UpdatedAt}
}

// withSecretOf is s as a creation and a new secret show it: the webhook and
// its secret, this once.
func withSecretOf(s app.WithSecret) gen.WebhookWithSecret {
	w := webhookOf(s.View)
	return gen.WebhookWithSecret{ID: w.ID, WorkspaceID: w.WorkspaceID, URL: w.URL, OwnerID: w.OwnerID, Project: w.Project, Issue: w.Issue,
		Cycle: w.Cycle, Module: w.Module, IssueComment: w.IssueComment, IsActive: w.IsActive, DisabledReason: w.DisabledReason,
		ConsecutiveFailures: w.ConsecutiveFailures, FailingSince: w.FailingSince, SecretAvailable: w.SecretAvailable, CreatedAt: w.CreatedAt,
		UpdatedAt: w.UpdatedAt, Secret: s.Secret}
}

// webhookList is list as the API shows it: [] for none, never null.
func webhookList(list []app.View) gen.WebhookList {
	out := gen.WebhookList{Data: make([]gen.Webhook, len(list))}
	for i, v := range list {
		out.Data[i] = webhookOf(v)
	}
	return out
}

// reasonOf is r as the API shows it: null for none.
func reasonOf(r domain.DisabledReason) nullable.Nullable[gen.WebhookDisabledReason] {
	if r == "" {
		return nullable.NewNullNullable[gen.WebhookDisabledReason]()
	}
	return nullable.NewNullableWithValue(gen.WebhookDisabledReason(r))
}

// sinceOf is the moment of a webhook's first failure in a row as the API
// shows it: null for none (M8 P2d spec §2.3).
func sinceOf(at *time.Time) nullable.Nullable[time.Time] {
	if at == nil {
		return nullable.NewNullNullable[time.Time]()
	}
	return nullable.NewNullableWithValue(*at)
}

// given is *v, or otherwise when v is left out.
func given(v *bool, otherwise bool) bool {
	if v == nil {
		return otherwise
	}
	return *v
}
