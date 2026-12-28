-- name: InsertLog :exec
-- The log row of a request sent, or of a delivery given up (M8 design 3.7, M8 P2c spec §2.7): every column, as the
-- attempt normalized them.
INSERT INTO webhook_logs (id, webhook_id, owner_id, delivery_id, event_id, event_type, attempt, request_url, request_headers,
                          request_body, request_truncated, response_status, error_kind, given_up_after, response_body, duration_ms, created_at)
VALUES (sqlc.arg(id), sqlc.arg(webhook_id), sqlc.arg(owner_id), sqlc.arg(delivery_id), sqlc.arg(event_id), sqlc.arg(event_type),
        sqlc.arg(attempt), sqlc.arg(request_url), sqlc.narg(request_headers), sqlc.arg(request_body), sqlc.arg(request_truncated),
        sqlc.narg(response_status), sqlc.narg(error_kind), sqlc.narg(given_up_after), sqlc.narg(response_body), sqlc.arg(duration_ms), sqlc.arg(created_at));

-- name: ListLogs :many
-- One page of the webhook's log rows rendered for the owner, newest first and then by id (M8 design 3.7, M8 P2c spec
-- §2.7): from the start, or after the cursor's row. No row rendered for another comes, whoever asks. The row comparison
-- casts both parameters, or sqlc types the id as a time (M2 design 3.14). webhook_logs_webhook_id_owner_id_created_at_idx
-- reads the page in its order.
SELECT id, webhook_id, owner_id, delivery_id, event_id, event_type, attempt, request_url, request_headers, request_body,
       request_truncated, response_status, error_kind, given_up_after, response_body, duration_ms, created_at
FROM webhook_logs
WHERE webhook_id = sqlc.arg(webhook_id) AND owner_id = sqlc.arg(owner_id)
  AND (sqlc.narg(cursor_created_at)::timestamptz IS NULL
       OR (created_at, id) < (sqlc.narg(cursor_created_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(row_limit);

-- name: ExpireLogs :execrows
-- At most batch of the log rows created before the bound, the oldest first, deleted for good (M8 design 4.3, M8 P2c
-- spec §2.7): cleanup.expire_logs's batch. A row another transaction holds is passed over, not waited for, and goes in
-- a later batch. The locked rows are a MATERIALIZED CTE, read once: an IN subquery the plan rescans locks again on each
-- scan, passing over the rows this statement deleted, so it deletes past its batch (M7-M8-05).
WITH doomed AS MATERIALIZED (
    SELECT d.id FROM webhook_logs AS d
    WHERE d.created_at < sqlc.arg(before)::timestamptz
    ORDER BY d.created_at
    LIMIT sqlc.arg(batch)
    FOR UPDATE SKIP LOCKED
)
DELETE FROM webhook_logs AS l
USING doomed
WHERE l.id = doomed.id;
