-- name: AssetProjectFacts :many
-- Whether, when and by whom each of ids was deleted, live ones too, without a lock: deleting is a project's last
-- change, so its last changer is the account that deleted it.
SELECT id, deleted_at, updated_by_id AS deleted_by_id FROM projects
WHERE id = ANY (sqlc.arg(ids)::uuid[])
ORDER BY id;
