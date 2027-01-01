-- name: DeletionScopeStamp :one
-- The deletion owner has locked the parent before rechecking these facts.
-- Hash identities in stable order. Never return personal rows or contents.
WITH affected AS (
    SELECT 1 AS area, id, id::text || ':' || xmin::text AS mark FROM webhooks
    WHERE deleted_at IS NULL AND workspace_id = sqlc.arg(workspace_id)
)
SELECT encode(sha256(convert_to(coalesce(string_agg(area::text || ':' || mark, ',' ORDER BY area, id), ''), 'UTF8')), 'hex')::text AS stamp
FROM affected;
