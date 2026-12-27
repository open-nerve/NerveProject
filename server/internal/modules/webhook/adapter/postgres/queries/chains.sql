-- name: InsertDeliveries :exec
-- The deliveries a write enqueues, in one statement (M8 P2d spec §2.5, R1): each array has one element per delivery;
-- none a test delivery, never tried, no step error, first due at next_attempt_at, the runtime clock's. nerve's own
-- write has no actor: the zero id here. The foreign key's check holds each webhook's row FOR KEY SHARE until the
-- transaction ends, which the end's fence waits for (R2).
INSERT INTO webhook_deliveries (id, webhook_id, event_id, event_type, occurred_at, actor_id, resource_kind, resource_id, changes, ping,
                                next_attempt_at)
SELECT d.id, d.webhook_id, d.event_id, d.event_type, d.occurred_at, nullif(d.actor_id, '00000000-0000-0000-0000-000000000000'::uuid),
       d.resource_kind, d.resource_id, d.changes, false, d.next_attempt_at
FROM ROWS FROM (unnest(sqlc.arg(ids)::uuid[]), unnest(sqlc.arg(webhook_ids)::uuid[]), unnest(sqlc.arg(event_ids)::uuid[]),
                unnest(sqlc.arg(event_types)::text[]), unnest(sqlc.arg(occurred_ats)::timestamptz[]), unnest(sqlc.arg(actor_ids)::uuid[]),
                unnest(sqlc.arg(resource_kinds)::text[]), unnest(sqlc.arg(resource_ids)::uuid[]), unnest(sqlc.arg(changes)::jsonb[]),
                unnest(sqlc.arg(next_attempt_ats)::timestamptz[]))
    AS d(id, webhook_id, event_id, event_type, occurred_at, actor_id, resource_kind, resource_id, changes, next_attempt_at);

-- name: StartChains :many
-- A chain, a new token and its beat at now, for each of the webhooks ids without one, wake_at cleared (M8 P2d spec
-- §2.5, R2): their rows locked in id order (R17). One another transaction holds is waited for, not passed over (a
-- write that rolled back would leave its rows without a chain); after the wait chain_id IS NULL is evaluated again on
-- the row's newest version, so one opened meanwhile is left out. A MATERIALIZED CTE, as the two others (M7-M8-05).
WITH picked AS MATERIALIZED (
    SELECT h.id FROM webhooks AS h
    WHERE h.id = ANY(sqlc.arg(ids)::uuid[]) AND h.chain_id IS NULL
    ORDER BY h.id
    FOR NO KEY UPDATE
)
UPDATE webhooks AS w
SET chain_id = gen_random_uuid(), chain_beat_at = sqlc.arg(now)::timestamptz, wake_at = NULL
FROM picked
WHERE w.id = picked.id
RETURNING w.id, w.workspace_id, w.chain_id;

-- name: Beat :execrows
-- The chain's check-in at now, only while chain_id is its token (M8 P2d spec §2.5, R12): no row, a token another
-- took. chain_beat_at is in no index, so the write can be a HOT update. A system's write: the admin's stays.
UPDATE webhooks
SET chain_beat_at = sqlc.arg(now)::timestamptz
WHERE id = sqlc.arg(id) AND chain_id = sqlc.arg(chain_id)::uuid;

-- name: HoldsChain :one
-- Whether chain_id is the webhook's token, without a lock (M8 P2d spec §2.5, R12).
SELECT EXISTS (SELECT 1 FROM webhooks WHERE id = sqlc.arg(id) AND chain_id = sqlc.arg(chain_id)::uuid);

-- name: InsertPing :one
-- A test delivery at the head of its webhook's chain, of no resource and with no changes (M8 P2d spec §2.5, R10):
-- with one pending already, the partial unique key webhook_deliveries_webhook_id_ping_key leaves it out, no row.
INSERT INTO webhook_deliveries (id, webhook_id, event_id, event_type, occurred_at, actor_id, changes, ping, next_attempt_at)
VALUES (sqlc.arg(id), sqlc.arg(webhook_id), sqlc.arg(event_id), sqlc.arg(event_type), sqlc.arg(occurred_at), sqlc.narg(actor_id), '[]', true,
        sqlc.arg(next_attempt_at))
ON CONFLICT (webhook_id) WHERE ping DO NOTHING
RETURNING id;

-- name: PendingPing :one
-- The id of the webhook's pending test delivery (M8 P2d spec §2.5, R10): a statement after the insert that met it.
SELECT id FROM webhook_deliveries WHERE webhook_id = sqlc.arg(webhook_id) AND ping;

-- name: HeadPing :one
-- The head's first probe: the webhook's pending test delivery (M8 P2d spec §2.5, R4, R10).
SELECT id, webhook_id, event_id, event_type, occurred_at, actor_id, resource_kind, resource_id, changes, ping, attempts, errors, next_attempt_at
FROM webhook_deliveries
WHERE webhook_id = sqlc.arg(webhook_id) AND ping
LIMIT 1;

-- name: HeadDue :one
-- The head's second probe: the webhook's row due by now earliest, then by id (M8 P2d spec §2.5, R4). Its own
-- condition, next_attempt_at in the head index's, reads one entry, or none, not the webhook's rows due later.
SELECT id, webhook_id, event_id, event_type, occurred_at, actor_id, resource_kind, resource_id, changes, ping, attempts, errors, next_attempt_at
FROM webhook_deliveries
WHERE webhook_id = sqlc.arg(webhook_id) AND NOT ping AND next_attempt_at <= sqlc.arg(now)::timestamptz
ORDER BY next_attempt_at, id
LIMIT 1;

-- name: FinishDelivery :exec
-- The row id deleted: delivered, given up or ended (M8 P2d spec §2.5).
DELETE FROM webhook_deliveries WHERE id = sqlc.arg(id);

-- name: RescheduleDelivery :exec
-- An attempt of the row id counted, the row due at at (M8 P2d spec §2.5, R4).
UPDATE webhook_deliveries
SET attempts = attempts + 1, next_attempt_at = sqlc.arg(at)::timestamptz
WHERE id = sqlc.arg(id);

-- name: RecordStepError :one
-- An error of a step on the row id counted, no attempt, the row due at at (M8 P2d spec §2.5, R12): how many it has had.
UPDATE webhook_deliveries
SET errors = errors + 1, next_attempt_at = sqlc.arg(at)::timestamptz
WHERE id = sqlc.arg(id)
RETURNING errors;

-- name: EndDeliveries :execrows
-- At most batch of the webhook's rows deleted, its pending test delivery only with with_ping (M8 P2d spec §2.5, R8),
-- in the head's order. The rows are a MATERIALIZED CTE, read once (M7-M8-05).
WITH doomed AS MATERIALIZED (
    SELECT p.id FROM webhook_deliveries AS p
    WHERE p.webhook_id = sqlc.arg(webhook_id)::uuid AND (sqlc.arg(with_ping)::boolean OR NOT p.ping)
    ORDER BY p.ping DESC, p.next_attempt_at, p.id
    LIMIT sqlc.arg(batch)
)
DELETE FROM webhook_deliveries AS d
USING doomed
WHERE d.id = doomed.id;

-- name: LockChain :one
-- The end's first step, its fence (M8 P2d spec §2.5, R2): the webhook's row FOR UPDATE while chain_id is its token. It
-- waits for every write that inserted a row of the webhook, whose foreign key's check holds the row FOR KEY SHARE, and
-- for a test delivery's write, which holds it FOR UPDATE, until they commit; after the wait the token's condition is
-- evaluated again on the row's newest version, so a token a reclaim took meanwhile reads no row (R12).
SELECT id FROM webhooks
WHERE id = sqlc.arg(id) AND chain_id = sqlc.arg(chain_id)::uuid
FOR UPDATE;

-- name: EndChain :exec
-- The end's third step (M8 P2d spec §2.5, R2): the chain and its beat cleared, wake_at the earliest moment of the
-- webhook's rows but the test delivery, read by the head index, or none. A system's write: the admin's stays.
UPDATE webhooks
SET chain_id = NULL, chain_beat_at = NULL,
    wake_at = (SELECT p.next_attempt_at FROM webhook_deliveries AS p
               WHERE p.webhook_id = sqlc.arg(id) AND NOT p.ping
               ORDER BY p.next_attempt_at, p.id
               LIMIT 1)
WHERE id = sqlc.arg(id);

-- name: WakeChains :many
-- A chain for at most batch of the webhooks without one whose wake_at is by now, the earliest first (M8 P2d spec
-- §2.5, R11): by webhooks_wake_at_idx. A webhook another transaction holds is passed over, for the next run. The rows
-- are a MATERIALIZED CTE, read once: an IN subquery the plan rescans locks again on each scan, passing over the rows
-- this statement wrote, so it would open past its batch (M7-M8-05).
WITH picked AS MATERIALIZED (
    SELECT h.id FROM webhooks AS h
    WHERE h.chain_id IS NULL AND h.wake_at <= sqlc.arg(now)::timestamptz
    ORDER BY h.wake_at
    LIMIT sqlc.arg(batch)
    FOR NO KEY UPDATE SKIP LOCKED
)
UPDATE webhooks AS w
SET chain_id = gen_random_uuid(), chain_beat_at = sqlc.arg(now)::timestamptz, wake_at = NULL
FROM picked
WHERE w.id = picked.id
RETURNING w.id, w.workspace_id, w.chain_id;

-- name: ReclaimChains :many
-- A new token and a beat at now for at most batch of the chains whose beat is before cutoff, the oldest first (M8 P2d
-- spec §2.5, R12): by webhooks_chain_id_idx; a chained webhook's wake_at is always none. A webhook another transaction
-- holds, such as an end's, is passed over. The old token then holds nothing. A MATERIALIZED CTE, as WakeChains.
WITH picked AS MATERIALIZED (
    SELECT h.id FROM webhooks AS h
    WHERE h.chain_id IS NOT NULL AND h.chain_beat_at < sqlc.arg(cutoff)::timestamptz
    ORDER BY h.chain_beat_at
    LIMIT sqlc.arg(batch)
    FOR NO KEY UPDATE SKIP LOCKED
)
UPDATE webhooks AS w
SET chain_id = gen_random_uuid(), chain_beat_at = sqlc.arg(now)::timestamptz
FROM picked
WHERE w.id = picked.id
RETURNING w.id, w.workspace_id, w.chain_id;

-- name: DropDeliveries :execrows
-- At most batch of all the pending rows deleted, passing over those another transaction holds (M8 P2d spec §2.5,
-- R11): deliveries are off. A MATERIALIZED CTE, read once (M7-M8-05).
WITH doomed AS MATERIALIZED (
    SELECT p.id FROM webhook_deliveries AS p
    ORDER BY p.id
    LIMIT sqlc.arg(batch)
    FOR UPDATE SKIP LOCKED
)
DELETE FROM webhook_deliveries AS d
USING doomed
WHERE d.id = doomed.id;

-- name: DisableForBacklog :exec
-- The webhook, while it is on and undeleted, turned off because its chain's head has fallen behind (M8 P2d spec §2.5,
-- R9): with the facts the judgement rests on, as the other system's writes of a webhook. The admin's last write
-- stays. FOR UPDATE, as DisableForOwner.
WITH held AS MATERIALIZED (
    SELECT h.id FROM webhooks AS h
    WHERE h.id = sqlc.arg(id) AND h.is_active AND h.deleted_at IS NULL
    FOR UPDATE
)
UPDATE webhooks AS w
SET is_active = false, disabled_reason = 'backlog'
FROM held
WHERE w.id = held.id;
