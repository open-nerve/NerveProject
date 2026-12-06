-- name: ForgetWorkspaceWebhooks :exec
-- A workspace's deletion (M8 P2b spec §2.7, R12), in its transaction, which holds the workspace's row FOR NO KEY UPDATE:
-- the workspace's undeleted webhooks soft deleted at the deletion's moment by its deleter, one statement; a webhook
-- deleted before keeps its deletion. The partial unique index on (workspace_id, url) serves it.
UPDATE webhooks
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
WHERE workspace_id = sqlc.arg(workspace_id) AND deleted_at IS NULL;
