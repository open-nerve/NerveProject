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
)

// The store is also the deliveries' (M8 P2c spec §2.7): the subscriber's
// ActiveHooks, an attempt's DeliveryStore and the log's DeliveryLogs.
var (
	_ app.ActiveHooks   = (*Store)(nil)
	_ app.DeliveryStore = (*Store)(nil)
	_ app.DeliveryLogs  = (*Store)(nil)
)

// ActiveHooks reads the workspace's undeleted webhooks that are on, each
// with its id, its workspace, its five kinds and on, by the partial index
// of those (deliveries.sql, app.ActiveHooks); never nil.
func (s *Store) ActiveHooks(ctx context.Context, workspaceID uuid.UUID) ([]domain.Webhook, error) {
	rows, err := s.queries(ctx).ActiveHooks(ctx, workspaceID)
	if err != nil {
		return nil, fmt.Errorf("read the active webhooks of workspace %s: %w", workspaceID, err)
	}
	out := make([]domain.Webhook, 0, len(rows))
	for _, r := range rows {
		out = append(out, domain.Webhook{ID: r.ID, WorkspaceID: workspaceID, Project: r.Project, Issue: r.Issue, Cycle: r.Cycle, Module: r.Module,
			IssueComment: r.IssueComment, Active: true})
	}
	return out, nil
}

// HookForDelivery reads the webhook id, deleted or not, with its secret
// sealed and its deletion; found is false when its row is gone
// (app.DeliveryStore).
func (s *Store) HookForDelivery(ctx context.Context, id uuid.UUID) (app.DeliveryHook, bool, error) {
	r, err := s.queries(ctx).HookForDelivery(ctx, id)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.DeliveryHook{}, false, nil
	case err != nil:
		return app.DeliveryHook{}, false, fmt.Errorf("read webhook %s for a delivery: %w", id, err)
	}
	w := webhookOf(gen.FindWebhookRow{ID: r.ID, WorkspaceID: r.WorkspaceID, Url: r.Url, SecretKeyID: r.SecretKeyID, OwnerID: r.OwnerID,
		Project: r.Project, Issue: r.Issue, Cycle: r.Cycle, Module: r.Module, IssueComment: r.IssueComment, IsActive: r.IsActive,
		DisabledReason: r.DisabledReason, ConsecutiveFailures: r.ConsecutiveFailures, FailingSince: r.FailingSince, CreatedByID: r.CreatedByID,
		UpdatedByID: r.UpdatedByID, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt})
	return app.DeliveryHook{Webhook: w, Sealed: r.SecretCiphertext, DeletedAt: r.DeletedAt}, true, nil
}

// DisableForOwner turns the undeleted webhook id that is on off for
// domain.DisabledOwnerNotAdmin while its owner is owner, otherwise it
// writes nothing (app.DeliveryStore). written is whether it wrote, by the
// rows the statement wrote (M8 P2d spec §2.3).
func (s *Store) DisableForOwner(ctx context.Context, id, owner uuid.UUID) (bool, error) {
	n, err := s.queries(ctx).DisableForOwner(ctx, gen.DisableForOwnerParams{ID: id, OwnerID: owner})
	if err != nil {
		return false, fmt.Errorf("turn webhook %s off for %s: %w", id, domain.DisabledOwnerNotAdmin, err)
	}
	return n > 0, nil
}

// DisableForSecret is DisableForOwner for domain.DisabledSecretUnavailable,
// while the webhook's key id is keyID.
func (s *Store) DisableForSecret(ctx context.Context, id uuid.UUID, keyID [16]byte) (bool, error) {
	n, err := s.queries(ctx).DisableForSecret(ctx, gen.DisableForSecretParams{ID: id, SecretKeyID: keyID[:]})
	if err != nil {
		return false, fmt.Errorf("turn webhook %s off for %s: %w", id, domain.DisabledSecretUnavailable, err)
	}
	return n > 0, nil
}

// DisableForBacklog turns the webhook, while on and undeleted, off for backlog (app.DeliveryStore, R9).
func (s *Store) DisableForBacklog(ctx context.Context, webhookID uuid.UUID) error {
	if err := s.queries(ctx).DisableForBacklog(ctx, webhookID); err != nil {
		return fmt.Errorf("turn webhook %s off for its backlog: %w", webhookID, err)
	}
	return nil
}

// RecordFailure counts a failed request of the undeleted webhook id at at,
// on the business clock, the first of its failures in a row keeping its
// moment; when final it turns one that is on off for failures once the
// first is after or more before at (app.DeliveryStore, M8 P2d spec §2.3).
// after is webhook.disable_after, which the configuration holds to 1s–720h.
func (s *Store) RecordFailure(ctx context.Context, id uuid.UUID, at time.Time, after time.Duration, final bool) error {
	if err := s.queries(ctx).RecordFailure(ctx, gen.RecordFailureParams{ID: id, At: at, Final: final, Cutoff: at.Add(-after)}); err != nil {
		return fmt.Errorf("count a failure of webhook %s: %w", id, err)
	}
	return nil
}

// ClearFailures clears the failures in a row of the undeleted webhook id
// and the moment of the first, writing nothing when it has none
// (app.DeliveryStore).
func (s *Store) ClearFailures(ctx context.Context, id uuid.UUID) error {
	if err := s.queries(ctx).ClearFailures(ctx, id); err != nil {
		return fmt.Errorf("clear the failures of webhook %s: %w", id, err)
	}
	return nil
}
