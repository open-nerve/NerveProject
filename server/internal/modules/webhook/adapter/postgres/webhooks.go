package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// urlKey is the partial unique index of a workspace's undeleted webhooks'
// URLs (00055): a write that breaks it is domain.ErrURLTaken (M8 P2b spec
// §2.9, R11).
const urlKey = "webhooks_workspace_id_url_key"

// ListWebhooks lists the workspace's undeleted webhooks, the newest
// created first, then by id descending, without a lock (webhooks.sql,
// app.Store); never nil.
func (s *Store) ListWebhooks(ctx context.Context, workspaceID uuid.UUID) ([]domain.Webhook, error) {
	rows, err := s.queries(ctx).ListWebhooks(ctx, workspaceID)
	if err != nil {
		return nil, fmt.Errorf("list the webhooks of workspace %s: %w", workspaceID, err)
	}
	out := make([]domain.Webhook, 0, len(rows))
	for _, r := range rows {
		out = append(out, webhookOf(gen.FindWebhookRow(r)))
	}
	return out, nil
}

// CountWebhooks counts the workspace's undeleted webhooks, on or off, in
// the transaction ctx carries or on the pool (webhooks.sql, app.Store):
// what a creation is held to (M8 P2c spec R23).
func (s *Store) CountWebhooks(ctx context.Context, workspaceID uuid.UUID) (int, error) {
	n, err := s.queries(ctx).CountWebhooks(ctx, workspaceID)
	if err != nil {
		return 0, fmt.Errorf("count the webhooks of workspace %s: %w", workspaceID, err)
	}
	return int(n), nil
}

// FindWebhook reads the undeleted webhook id without a lock; found is
// false when there is none (app.Store).
func (s *Store) FindWebhook(ctx context.Context, id uuid.UUID) (domain.Webhook, bool, error) {
	r, err := s.queries(ctx).FindWebhook(ctx, id)
	return foundWebhook(r, err, "read", id)
}

// LockWebhook reads the undeleted webhook id locked FOR UPDATE until the
// transaction ctx carries ends; found is false when there is none, also
// one deleted while the lock waited (app.Store).
func (s *Store) LockWebhook(ctx context.Context, id uuid.UUID) (domain.Webhook, bool, error) {
	r, err := s.queries(ctx).LockWebhook(ctx, id)
	return foundWebhook(gen.FindWebhookRow(r), err, "lock", id)
}

// InsertWebhook stores the new webhook w, every column of it, its secret
// sealed as sealed under w's key id (app.Store). A URL another undeleted
// webhook of the workspace has is domain.ErrURLTaken. The domain and the
// use case checked every value, so a CHECK's or a foreign key's violation
// is a bug: an internal error, not a domain error.
func (s *Store) InsertWebhook(ctx context.Context, w domain.Webhook, sealed []byte) error {
	err := s.queries(ctx).InsertWebhook(ctx, gen.InsertWebhookParams{ID: w.ID, WorkspaceID: w.WorkspaceID, Url: w.URL, SecretCiphertext: sealed,
		SecretKeyID: w.SecretKeyID[:], OwnerID: w.OwnerID, Project: w.Project, Issue: w.Issue, Cycle: w.Cycle, Module: w.Module,
		IssueComment: w.IssueComment, IsActive: w.Active, DisabledReason: reasonColumn(w.DisabledReason),
		ConsecutiveFailures: int32(w.ConsecutiveFailures), FailingSince: w.FailingSince, CreatedByID: w.CreatedByID, UpdatedByID: w.UpdatedByID,
		CreatedAt: w.CreatedAt, UpdatedAt: w.UpdatedAt})
	if err != nil {
		return urlTaken(fmt.Sprintf("create webhook %s", w.ID), err)
	}
	return nil
}

// UpdateWebhook writes c's columns of the undeleted webhook c.ID, never its
// sealed secret or its key id (webhooks.sql, app.Store). A URL another
// undeleted webhook of the workspace has is domain.ErrURLTaken.
func (s *Store) UpdateWebhook(ctx context.Context, c app.Change) error {
	err := s.queries(ctx).UpdateWebhook(ctx, gen.UpdateWebhookParams{ID: c.ID, Url: c.URL, Project: c.Project, Issue: c.Issue, Cycle: c.Cycle,
		Module: c.Module, IssueComment: c.IssueComment, IsActive: c.Active, DisabledReason: reasonColumn(c.DisabledReason),
		ConsecutiveFailures: int32(c.ConsecutiveFailures), FailingSince: c.FailingSince, OwnerID: c.OwnerID, UpdatedAt: c.UpdatedAt,
		UpdatedByID: c.UpdatedByID})
	if err != nil {
		return urlTaken(fmt.Sprintf("change webhook %s", c.ID), err)
	}
	return nil
}

// RegenerateSecret writes n's columns of the undeleted webhook n.ID: its
// new sealed secret and key id, never its URL or its kinds (webhooks.sql,
// app.Store).
func (s *Store) RegenerateSecret(ctx context.Context, n app.NewSecret) error {
	err := s.queries(ctx).RegenerateWebhookSecret(ctx, gen.RegenerateWebhookSecretParams{ID: n.ID, SecretCiphertext: n.Sealed,
		SecretKeyID: n.KeyID[:], OwnerID: n.OwnerID, IsActive: n.Active, DisabledReason: reasonColumn(n.DisabledReason),
		ConsecutiveFailures: int32(n.ConsecutiveFailures), FailingSince: n.FailingSince, UpdatedAt: n.UpdatedAt, UpdatedByID: n.UpdatedByID})
	if err != nil {
		return fmt.Errorf("give webhook %s a new secret: %w", n.ID, err)
	}
	return nil
}

// DeleteWebhook soft-deletes the undeleted webhook id, deleted and last
// changed by by at at; its owner stays, and one deleted already keeps its
// deletion (app.Store).
func (s *Store) DeleteWebhook(ctx context.Context, id uuid.UUID, at time.Time, by uuid.UUID) error {
	if err := s.queries(ctx).DeleteWebhook(ctx, gen.DeleteWebhookParams{ID: id, At: at, By: by}); err != nil {
		return fmt.Errorf("delete webhook %s: %w", id, err)
	}
	return nil
}

// urlTaken is err, a write's of a webhook, as domain.ErrURLTaken when it
// broke urlKey; any other error is the write's.
func urlTaken(write string, err error) error {
	if postgres.UniqueViolation(err, urlKey) {
		return domain.ErrURLTaken
	}
	return fmt.Errorf("%s: %w", write, err)
}

// foundWebhook is the webhook a read of id gave, found when there was one;
// err is the read's.
func foundWebhook(r gen.FindWebhookRow, err error, what string, id uuid.UUID) (domain.Webhook, bool, error) {
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return domain.Webhook{}, false, nil
	case err != nil:
		return domain.Webhook{}, false, fmt.Errorf("%s webhook %s: %w", what, id, err)
	}
	return webhookOf(r), true, nil
}

// webhookOf is the webhook a row of webhooks.sql's reads holds. Its key id
// is 16 bytes, webhooks_secret_key_id_check's.
func webhookOf(r gen.FindWebhookRow) domain.Webhook {
	w := domain.Webhook{ID: r.ID, WorkspaceID: r.WorkspaceID, URL: r.Url, OwnerID: r.OwnerID, Project: r.Project, Issue: r.Issue, Cycle: r.Cycle,
		Module: r.Module, IssueComment: r.IssueComment, Active: r.IsActive, ConsecutiveFailures: int(r.ConsecutiveFailures),
		FailingSince: r.FailingSince, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, CreatedByID: r.CreatedByID, UpdatedByID: r.UpdatedByID}
	copy(w.SecretKeyID[:], r.SecretKeyID)
	if r.DisabledReason != nil {
		w.DisabledReason = domain.DisabledReason(*r.DisabledReason)
	}
	return w
}

// reasonColumn is reason as disabled_reason holds it: NULL for none.
func reasonColumn(reason domain.DisabledReason) *string {
	if reason == "" {
		return nil
	}
	column := string(reason)
	return &column
}

func (s *Store) WebhookGeneration(ctx context.Context, id uuid.UUID) (string, error) {
	return s.queries(ctx).WebhookGeneration(ctx, id)
}
