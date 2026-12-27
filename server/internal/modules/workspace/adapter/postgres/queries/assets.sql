-- name: ShareAssetWorkspaces :many
-- The undeleted workspaces among ids, FOR SHARE in id order: the workspaces' lock of a write of assets they host. After
-- a wait, Postgres evaluates deleted_at IS NULL again on the row's newest version: one deleted meanwhile is left out.
SELECT id FROM workspaces
WHERE id = ANY (sqlc.arg(ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id
FOR SHARE;

-- name: AssetWorkspaceFacts :many
-- Whether, when and by whom each of ids was deleted, live ones too, without a lock: deleting is a workspace's last
-- change, so its last changer is the account that deleted it.
SELECT id, deleted_at, updated_by_id AS deleted_by_id FROM workspaces
WHERE id = ANY (sqlc.arg(ids)::uuid[])
ORDER BY id;
