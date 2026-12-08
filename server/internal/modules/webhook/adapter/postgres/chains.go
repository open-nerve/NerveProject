package postgresadapter

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// The store keeps the webhooks' chains of pending deliveries (chains.sql, app.Chains, M8 P2d spec §2.5): the rows of
// webhook_deliveries and the chain's three columns of webhooks, chain_id, chain_beat_at and wake_at (00058).

// chainStarts is a write transaction's set of webhooks whose chains start just before it commits, and the start its
// first StartAtCommit registered (app.ChainsAtCommit).
type chainStarts struct {
	ids   map[uuid.UUID]bool
	start func(ctx context.Context, webhookIDs []uuid.UUID) error
}

// BeforeCommit runs the start once over the set, sorted by id, in the transaction (postgres.CommitHook).
func (c *chainStarts) BeforeCommit(ctx context.Context) error {
	return c.start(ctx, slices.SortedFunc(maps.Keys(c.ids), uuid.UUID.Compare))
}

type chainStartsKey struct{}

// StartAtCommit adds webhookIDs to the write transaction's set of chains to start, registering start, once, as its
// commit hook (app.ChainsAtCommit, M8 P2d spec R17).
func (s *Store) StartAtCommit(ctx context.Context, webhookIDs []uuid.UUID, start func(ctx context.Context, webhookIDs []uuid.UUID) error) error {
	set, err := postgres.BeforeCommit(ctx, chainStartsKey{}, func() *chainStarts { return &chainStarts{ids: map[uuid.UUID]bool{}, start: start} })
	if err != nil {
		return fmt.Errorf("start the chains of %d webhooks at the commit: %w", len(webhookIDs), err)
	}
	for _, id := range webhookIDs {
		set.ids[id] = true
	}
	return nil
}

// InsertDeliveries inserts ds in one statement, none a test delivery (app.Chains): never tried, no step error, first
// due at its Due, its changes JSON, an empty list for none. The foreign key's check holds each webhook's row FOR KEY
// SHARE until the transaction ends (R2).
func (s *Store) InsertDeliveries(ctx context.Context, ds []app.PendingDelivery) error {
	p := gen.InsertDeliveriesParams{}
	for _, d := range ds {
		changes := d.Event.Changes
		if changes == nil {
			changes = []domain.Change{}
		}
		body, err := json.Marshal(changes)
		if err != nil {
			return fmt.Errorf("store the changes of delivery %s: %w", d.ID, err)
		}
		var actor uuid.UUID // nerve's own write: the zero id, which the statement stores as none
		if d.Event.ActorID != nil {
			actor = *d.Event.ActorID
		}
		p.Ids, p.WebhookIds, p.EventIds = append(p.Ids, d.ID), append(p.WebhookIds, d.WebhookID), append(p.EventIds, d.Event.ID)
		p.EventTypes, p.OccurredAts, p.ActorIds = append(p.EventTypes, d.Event.Type), append(p.OccurredAts, d.Event.OccurredAt), append(p.ActorIds, actor)
		p.ResourceKinds, p.ResourceIds = append(p.ResourceKinds, string(d.Event.Resource.Kind)), append(p.ResourceIds, d.Event.Resource.ID)
		p.Changes, p.NextAttemptAts = append(p.Changes, body), append(p.NextAttemptAts, d.Due)
	}
	if err := s.queries(ctx).InsertDeliveries(ctx, p); err != nil {
		return fmt.Errorf("store %d pending deliveries: %w", len(ds), err)
	}
	return nil
}

// StartChains opens a chain for each of webhookIDs without one, in id order, and answers those it opened, each with
// its workspace and new token (app.Chains, R2, R17).
func (s *Store) StartChains(ctx context.Context, webhookIDs []uuid.UUID, now time.Time) ([]app.Chain, error) {
	rows, err := s.queries(ctx).StartChains(ctx, gen.StartChainsParams{Ids: webhookIDs, Now: now})
	if err != nil {
		return nil, fmt.Errorf("start the chains of %d webhooks: %w", len(webhookIDs), err)
	}
	out := make([]app.Chain, 0, len(rows))
	for _, r := range rows {
		out = append(out, app.Chain{WebhookID: r.ID, WorkspaceID: r.WorkspaceID, ChainID: *r.ChainID})
	}
	return out, nil
}

// Beat records the chain's check-in at now while chainID is the webhook's token (app.Chains, R12).
func (s *Store) Beat(ctx context.Context, webhookID, chainID uuid.UUID, now time.Time) (bool, error) {
	n, err := s.queries(ctx).Beat(ctx, gen.BeatParams{ID: webhookID, ChainID: chainID, Now: now})
	if err != nil {
		return false, fmt.Errorf("record the beat of the chain of webhook %s: %w", webhookID, err)
	}
	return n > 0, nil
}

// HoldsChain tells, without a lock, whether chainID is the webhook's token (app.Chains, R12).
func (s *Store) HoldsChain(ctx context.Context, webhookID, chainID uuid.UUID) (bool, error) {
	held, err := s.queries(ctx).HoldsChain(ctx, gen.HoldsChainParams{ID: webhookID, ChainID: chainID})
	if err != nil {
		return false, fmt.Errorf("read the chain of webhook %s: %w", webhookID, err)
	}
	return held, nil
}

// EnqueuePing inserts the test delivery d at the head of its webhook's chain, or coalesces it into the pending one
// (app.Chains, R10).
func (s *Store) EnqueuePing(ctx context.Context, d app.PendingDelivery) (uuid.UUID, error) {
	return enqueuePing(ctx, s.queries(ctx), d)
}

// pingQueries are enqueuePing's two statements.
type pingQueries interface {
	InsertPing(ctx context.Context, arg gen.InsertPingParams) (uuid.UUID, error)
	PendingPing(ctx context.Context, webhookID uuid.UUID) (uuid.UUID, error)
}

// enqueuePing inserts d, a test delivery; one the webhook has pending already leaves it out, and its id, read by a
// statement after, is the answer. That one may end between the two statements (re-108 m8): with none to read, it
// inserts d again, in two rounds at most.
func enqueuePing(ctx context.Context, q pingQueries, d app.PendingDelivery) (uuid.UUID, error) {
	for range 2 {
		id, err := q.InsertPing(ctx, gen.InsertPingParams{ID: d.ID, WebhookID: d.WebhookID, EventID: d.Event.ID, EventType: d.Event.Type,
			OccurredAt: d.Event.OccurredAt, ActorID: d.Event.ActorID, NextAttemptAt: d.Due})
		if !errors.Is(err, pgx.ErrNoRows) {
			if err != nil {
				return uuid.UUID{}, fmt.Errorf("enqueue a test delivery of webhook %s: %w", d.WebhookID, err)
			}
			return id, nil
		}
		id, err = q.PendingPing(ctx, d.WebhookID)
		if !errors.Is(err, pgx.ErrNoRows) {
			if err != nil {
				return uuid.UUID{}, fmt.Errorf("read the pending test delivery of webhook %s: %w", d.WebhookID, err)
			}
			return id, nil
		}
	}
	return uuid.UUID{}, fmt.Errorf("enqueue a test delivery of webhook %s: the pending one ended twice before it was read", d.WebhookID)
}

// Head reads the chain's head while chainID is the webhook's token (app.Chains, R4, R12): its pending test delivery,
// else its row due by now earliest.
func (s *Store) Head(ctx context.Context, webhookID, chainID uuid.UUID, now time.Time) (app.HeadRow, app.HeadState, error) {
	q := s.queries(ctx)
	held, err := q.HoldsChain(ctx, gen.HoldsChainParams{ID: webhookID, ChainID: chainID})
	if err != nil {
		return app.HeadRow{}, 0, fmt.Errorf("read the chain of webhook %s: %w", webhookID, err)
	}
	if !held {
		return app.HeadRow{}, app.HeadStale, nil
	}
	head, found, err := pending(ctx, q, webhookID, now)
	if err != nil || !found {
		return app.HeadRow{}, app.HeadNone, err
	}
	return head, app.HeadFound, nil
}

// pending reads the webhook's pending test delivery, else its row due by now earliest, then by id: two probes of the
// head index, each by its own condition (re-107 m3), with its attempts and its steps' errors, from which the drain
// counts the next one's backoff (R12). found is false for neither.
func pending(ctx context.Context, q *gen.Queries, webhookID uuid.UUID, now time.Time) (app.HeadRow, bool, error) {
	r, err := q.HeadPing(ctx, webhookID)
	if errors.Is(err, pgx.ErrNoRows) {
		r, err = q.HeadDue(ctx, gen.HeadDueParams{WebhookID: webhookID, Now: now})
	}
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return app.HeadRow{}, false, nil
	case err != nil:
		return app.HeadRow{}, false, fmt.Errorf("read the head of the chain of webhook %s: %w", webhookID, err)
	}
	head := app.HeadRow{ID: r.ID, Ping: r.Ping, EventID: r.EventID, EventType: r.EventType, OccurredAt: r.OccurredAt, ActorID: r.ActorID,
		Changes: r.Changes, Attempts: int(r.Attempts), Errors: int(r.Errors)}
	if r.ResourceKind != nil && r.ResourceID != nil {
		head.Resource = domain.Resource{Kind: domain.Kind(*r.ResourceKind), ID: *r.ResourceID}
	}
	return head, true, nil
}

// Finish deletes the row id (app.Chains).
func (s *Store) Finish(ctx context.Context, id uuid.UUID) error {
	if err := s.queries(ctx).FinishDelivery(ctx, id); err != nil {
		return fmt.Errorf("end pending delivery %s: %w", id, err)
	}
	return nil
}

// Reschedule counts an attempt of the row id and makes it due at at (app.Chains).
func (s *Store) Reschedule(ctx context.Context, id uuid.UUID, at time.Time) error {
	if err := s.queries(ctx).RescheduleDelivery(ctx, gen.RescheduleDeliveryParams{ID: id, At: at}); err != nil {
		return fmt.Errorf("reschedule pending delivery %s: %w", id, err)
	}
	return nil
}

// RecordStepError counts a step's error on the row id, makes it due at at and answers how many it has had; 0 for a
// row that is gone (app.Chains, R12).
func (s *Store) RecordStepError(ctx context.Context, id uuid.UUID, at time.Time) (int, error) {
	n, err := s.queries(ctx).RecordStepError(ctx, gen.RecordStepErrorParams{ID: id, At: at})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return 0, nil
	case err != nil:
		return 0, fmt.Errorf("record a step's error on pending delivery %s: %w", id, err)
	}
	return int(n), nil
}

// EndDeliveries deletes at most batch of the webhook's rows, its pending test delivery only when withPing, and
// answers how many (app.Chains, R8).
func (s *Store) EndDeliveries(ctx context.Context, webhookID uuid.UUID, withPing bool, batch int) (int, error) {
	limit, err := batchOf(batch)
	if err != nil {
		return 0, fmt.Errorf("end the pending deliveries of webhook %s: %w", webhookID, err)
	}
	n, err := s.queries(ctx).EndDeliveries(ctx, gen.EndDeliveriesParams{WebhookID: webhookID, WithPing: withPing, Batch: limit})
	if err != nil {
		return 0, fmt.Errorf("end the pending deliveries of webhook %s: %w", webhookID, err)
	}
	return int(n), nil
}

// EndIfIdle ends the chain chainID of the webhook unless something is due, in the transaction ctx carries
// (app.Chains, R2): ① the fence, the webhook's row FOR UPDATE; ② a statement after, the head's two probes, by now read
// once the lock is held: a write the fence waited for made its row due at a moment it read before it committed, so no
// later than this one (the whole-branch review's minor 1) as long as both moments come from one clock that never goes
// back, this process's runtime clock; ③ the end. With more processes, an ending process whose clock is δ behind the
// writer's judges a row made due within δ not yet due: the chain ends and the row waits for a relink, the behaviour
// before that fix, nothing lost or sent twice (P2d's limited review, minor 2). Without a transaction the fence's lock
// would end with its statement, before the look: an error.
func (s *Store) EndIfIdle(ctx context.Context, webhookID, chainID uuid.UUID, now func() time.Time) (more, stale bool, err error) {
	if _, ok := postgres.Tx(ctx); !ok {
		return false, false, fmt.Errorf("end the chain of webhook %s: ending a chain requires a transaction", webhookID)
	}
	q := s.queries(ctx)
	_, err = q.LockChain(ctx, gen.LockChainParams{ID: webhookID, ChainID: chainID})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return false, true, nil
	case err != nil:
		return false, false, fmt.Errorf("lock the chain of webhook %s: %w", webhookID, err)
	}
	if _, more, err = pending(ctx, q, webhookID, now()); err != nil || more {
		return more, false, err
	}
	if err := q.EndChain(ctx, webhookID); err != nil {
		return false, false, fmt.Errorf("end the chain of webhook %s: %w", webhookID, err)
	}
	return false, false, nil
}

// WakeChains opens a chain for at most batch of the webhooks without one whose wake_at is by now (app.Chains, R11).
func (s *Store) WakeChains(ctx context.Context, now time.Time, batch int) ([]app.Chain, error) {
	limit, err := batchOf(batch)
	if err != nil {
		return nil, fmt.Errorf("wake the chains: %w", err)
	}
	rows, err := s.queries(ctx).WakeChains(ctx, gen.WakeChainsParams{Now: now, Batch: limit})
	if err != nil {
		return nil, fmt.Errorf("wake the chains due by %s: %w", now.Format(time.RFC3339Nano), err)
	}
	out := make([]app.Chain, 0, len(rows))
	for _, r := range rows {
		out = append(out, app.Chain{WebhookID: r.ID, WorkspaceID: r.WorkspaceID, ChainID: *r.ChainID})
	}
	return out, nil
}

// ReclaimChains gives at most batch of the chains whose beat is before cutoff a new token and a beat at now
// (app.Chains, R12).
func (s *Store) ReclaimChains(ctx context.Context, now, cutoff time.Time, batch int) ([]app.Chain, error) {
	limit, err := batchOf(batch)
	if err != nil {
		return nil, fmt.Errorf("reclaim the chains: %w", err)
	}
	rows, err := s.queries(ctx).ReclaimChains(ctx, gen.ReclaimChainsParams{Now: now, Cutoff: cutoff, Batch: limit})
	if err != nil {
		return nil, fmt.Errorf("reclaim the chains that beat before %s: %w", cutoff.Format(time.RFC3339Nano), err)
	}
	out := make([]app.Chain, 0, len(rows))
	for _, r := range rows {
		out = append(out, app.Chain{WebhookID: r.ID, WorkspaceID: r.WorkspaceID, ChainID: *r.ChainID})
	}
	return out, nil
}

// DropDeliveries deletes at most batch of all the pending rows and answers how many (app.Chains, R11).
func (s *Store) DropDeliveries(ctx context.Context, batch int) (int, error) {
	limit, err := batchOf(batch)
	if err != nil {
		return 0, fmt.Errorf("drop the pending deliveries: %w", err)
	}
	n, err := s.queries(ctx).DropDeliveries(ctx, limit)
	if err != nil {
		return 0, fmt.Errorf("drop the pending deliveries: %w", err)
	}
	return int(n), nil
}

// DisableForBacklog turns the webhook, while on and undeleted, off for backlog (app.Chains, R9).
func (s *Store) DisableForBacklog(ctx context.Context, webhookID uuid.UUID) error {
	if err := s.queries(ctx).DisableForBacklog(ctx, webhookID); err != nil {
		return fmt.Errorf("turn webhook %s off for its backlog: %w", webhookID, err)
	}
	return nil
}

// batchOf is batch as the statements' LIMIT takes it, from 1 to 2147483647.
func batchOf(batch int) (int32, error) {
	if batch < 1 || batch > math.MaxInt32 {
		return 0, fmt.Errorf("the batch must be from 1 to 2147483647, got %d", batch)
	}
	return int32(batch), nil
}
