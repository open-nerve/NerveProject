-- name: WebhookCycleRow :one
-- A webhook render's cycle (M8 P2c spec 2.9): its workspace, project and creator, which cycle.read decides on, as the read
-- API's, and whether it is deleted; archived or not, deleted or not, without a lock, in the transaction of the caller,
-- the webhook worker's read-only snapshot. Its project is read whether deleted or not: the Authorizer refuses it.
SELECT workspace_id, project_id, created_by_id, (deleted_at IS NOT NULL)::boolean AS deleted
FROM cycles
WHERE id = sqlc.arg(id);

-- name: WebhookModuleRow :one
-- A webhook render's module (M8 P2c spec 2.9), as WebhookCycleRow: module.read decides on it.
SELECT workspace_id, project_id, created_by_id, (deleted_at IS NOT NULL)::boolean AS deleted
FROM modules
WHERE id = sqlc.arg(id);
