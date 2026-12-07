-- name: ActiveHooks :many
-- The workspace's undeleted webhooks that are on, each with its id and its five kinds (M8 P2c spec §2.7, §2.8): what
-- the subscriber of the deliveries reads once per workspace of a publication, in its transaction. The partial index
-- webhooks_workspace_id_active_idx (00055) has these rows alone, so a workspace with none costs one probe of it.
SELECT id, project, issue, cycle, module, issue_comment
FROM webhooks
WHERE workspace_id = sqlc.arg(workspace_id) AND is_active AND deleted_at IS NULL;

-- name: HookForDelivery :one
-- The webhook id as an attempt reads it (M8 P2c spec §2.7, §2.10 step 3), deleted or not: every column, its sealed
-- secret and its deletion. No row only once the purge took it.
SELECT id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, project, issue, cycle, module, issue_comment, is_active,
       disabled_reason, consecutive_failures, failing_since, created_by_id, updated_by_id, created_at, updated_at, deleted_at
FROM webhooks
WHERE id = sqlc.arg(id);

-- name: DisableForOwner :execrows
-- The undeleted webhook id, on, turned off because its owner, as the attempt read him, is no longer an admin (M8 P2c
-- spec §2.7, re-106 m5): only while he still owns it, as the attempt read the row without a lock; the rows it wrote
-- tell whether it did (M8 P2d spec §2.3, re-108 m3). The admin's last write stays (R9).
UPDATE webhooks
SET is_active = false, disabled_reason = 'owner_not_admin'
WHERE id = sqlc.arg(id) AND deleted_at IS NULL AND is_active AND owner_id = sqlc.arg(owner_id);

-- name: DisableForSecret :execrows
-- The undeleted webhook id, on, turned off because its secret, sealed under the key id the attempt read, no longer
-- opens (M8 P2c spec §2.7, re-106 m5): only while it is still sealed under that key; the rows it wrote tell whether it
-- did (M8 P2d spec §2.3, re-108 m3). The admin's last write stays (R9).
UPDATE webhooks
SET is_active = false, disabled_reason = 'secret_unavailable'
WHERE id = sqlc.arg(id) AND deleted_at IS NULL AND is_active AND secret_key_id = sqlc.arg(secret_key_id);

-- name: RecordFailure :exec
-- One more failed request of the undeleted webhook id at at, on the business clock (M8 P2d spec §2.3, R7, R13): every
-- one counts in its failures in a row, and the first keeps its moment (failing_since), which no later one moves. Only a
-- final one, a delivery's last attempt or one blocked, judges the window (re-107 I5): one on whose first failure was at
-- or before cutoff, at less webhook.disable_after, is turned off for failures in this statement; one off already keeps
-- its reason, none or another (M8 P2c spec R9). One statement, so failures at once count each, the later judging on
-- the earlier's moment. The admin's last write stays.
UPDATE webhooks
SET consecutive_failures = consecutive_failures + 1,
    failing_since        = coalesce(failing_since, sqlc.arg(at)::timestamptz),
    is_active            = is_active AND NOT (sqlc.arg(final)::boolean AND coalesce(failing_since, sqlc.arg(at)) <= sqlc.arg(cutoff)::timestamptz),
    disabled_reason      = CASE WHEN is_active AND sqlc.arg(final) AND coalesce(failing_since, sqlc.arg(at)) <= sqlc.arg(cutoff)
                                THEN 'failures' ELSE disabled_reason END
WHERE id = sqlc.arg(id) AND deleted_at IS NULL;

-- name: ClearFailures :exec
-- The failures in a row of the undeleted webhook id and the moment of the first cleared after a success (M8 P2c spec
-- §2.7, M8 P2d spec §2.3): no write when it has none, so a healthy webhook's deliveries cost none. The admin's last
-- write stays (R9).
UPDATE webhooks
SET consecutive_failures = 0, failing_since = NULL
WHERE id = sqlc.arg(id) AND deleted_at IS NULL AND consecutive_failures <> 0;
