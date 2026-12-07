-- name: ListWebhooks :many
-- The workspace's undeleted webhooks, the newest created first, then by id (M8 P2b spec §2.8, §2.9): every column but
-- the sealed secret, which no read answers, and the deletion. An index on workspace_id finds them.
SELECT id, workspace_id, url, secret_key_id, owner_id, project, issue, cycle, module, issue_comment, is_active,
       disabled_reason, consecutive_failures, failing_since, created_by_id, updated_by_id, created_at, updated_at
FROM webhooks
WHERE workspace_id = sqlc.arg(workspace_id) AND deleted_at IS NULL
ORDER BY created_at DESC, id DESC;

-- name: FindWebhook :one
-- The undeleted webhook id, read without a lock: a call by its id reads it first to decide (M8 P2b spec §2.8 step 1).
SELECT id, workspace_id, url, secret_key_id, owner_id, project, issue, cycle, module, issue_comment, is_active,
       disabled_reason, consecutive_failures, failing_since, created_by_id, updated_by_id, created_at, updated_at
FROM webhooks
WHERE id = sqlc.arg(id) AND deleted_at IS NULL;

-- name: LockWebhook :one
-- The undeleted webhook id, locked FOR UPDATE after its workspace's FOR SHARE (M8 P2b spec §2.8 step 4): a write's read
-- under its locks. After a wait Postgres evaluates deleted_at IS NULL again on the row's newest version, so one deleted
-- meanwhile reads no row.
SELECT id, workspace_id, url, secret_key_id, owner_id, project, issue, cycle, module, issue_comment, is_active,
       disabled_reason, consecutive_failures, failing_since, created_by_id, updated_by_id, created_at, updated_at
FROM webhooks
WHERE id = sqlc.arg(id) AND deleted_at IS NULL
FOR UPDATE;

-- name: InsertWebhook :exec
-- A new webhook, every column but its deletion; its secret sealed, with the key id it is sealed under (M8 P2b spec
-- §2.8 step 5).
INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, project, issue, cycle, module,
                      issue_comment, is_active, disabled_reason, consecutive_failures, failing_since, created_by_id,
                      updated_by_id, created_at, updated_at)
VALUES (sqlc.arg(id), sqlc.arg(workspace_id), sqlc.arg(url), sqlc.arg(secret_ciphertext), sqlc.arg(secret_key_id),
        sqlc.arg(owner_id), sqlc.arg(project), sqlc.arg(issue), sqlc.arg(cycle), sqlc.arg(module), sqlc.arg(issue_comment),
        sqlc.arg(is_active), sqlc.narg(disabled_reason), sqlc.arg(consecutive_failures), sqlc.narg(failing_since),
        sqlc.narg(created_by_id), sqlc.narg(updated_by_id), sqlc.arg(created_at), sqlc.arg(updated_at));

-- name: UpdateWebhook :exec
-- A change of the undeleted webhook id (M8 P2b spec §2.9, re-105 I4): its URL, its five kinds, whether it is on, why not
-- and its failures and their moment (M8 P2d spec §2.3), its owner and its last change. Never its sealed secret or its
-- key id, which only a new secret writes.
UPDATE webhooks
SET url                  = sqlc.arg(url),
    project              = sqlc.arg(project),
    issue                = sqlc.arg(issue),
    cycle                = sqlc.arg(cycle),
    module               = sqlc.arg(module),
    issue_comment        = sqlc.arg(issue_comment),
    is_active            = sqlc.arg(is_active),
    disabled_reason      = sqlc.narg(disabled_reason),
    consecutive_failures = sqlc.arg(consecutive_failures),
    failing_since        = sqlc.narg(failing_since),
    owner_id             = sqlc.arg(owner_id),
    updated_at           = sqlc.arg(updated_at),
    updated_by_id        = sqlc.narg(updated_by_id)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL;

-- name: RegenerateWebhookSecret :exec
-- A new secret of the undeleted webhook id (M8 P2b spec §2.9, re-105 I4): its sealed secret and the key id it is sealed
-- under, its owner, whether it is on, why not and its failures and their moment (M8 P2d spec §2.3), and its last
-- change. Never its URL or its kinds.
UPDATE webhooks
SET secret_ciphertext    = sqlc.arg(secret_ciphertext),
    secret_key_id        = sqlc.arg(secret_key_id),
    owner_id             = sqlc.arg(owner_id),
    is_active            = sqlc.arg(is_active),
    disabled_reason      = sqlc.narg(disabled_reason),
    consecutive_failures = sqlc.arg(consecutive_failures),
    failing_since        = sqlc.narg(failing_since),
    updated_at           = sqlc.arg(updated_at),
    updated_by_id        = sqlc.narg(updated_by_id)
WHERE id = sqlc.arg(id) AND deleted_at IS NULL;

-- name: DeleteWebhook :exec
-- The undeleted webhook id soft deleted by one account at one moment, its last change the same; its owner stays (M8
-- design 3.6). One deleted already keeps its deletion.
UPDATE webhooks
SET deleted_at    = sqlc.arg(at)::timestamptz,
    updated_at    = sqlc.arg(at),
    updated_by_id = sqlc.arg(by)::uuid
WHERE id = sqlc.arg(id) AND deleted_at IS NULL;

-- name: CountWebhooks :one
-- How many undeleted webhooks the workspace has, on or off: a creation is refused at webhook.max_per_workspace (M8 P2c
-- spec R23), counted once before its address is resolved and again under its workspace's FOR NO KEY UPDATE, which
-- another creation waits for, so the second count is final. An index on workspace_id finds them.
SELECT count(*)
FROM webhooks
WHERE workspace_id = sqlc.arg(workspace_id) AND deleted_at IS NULL;
