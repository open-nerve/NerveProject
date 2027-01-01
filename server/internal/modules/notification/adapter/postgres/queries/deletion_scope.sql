-- name: DeletionScopeStamp :one
-- The deletion owner has locked the parent before rechecking these facts.
-- Hash identities in stable order. Never return personal rows or contents.
WITH affected AS (
    SELECT 1 AS area, id, id::text AS mark FROM notifications r
    WHERE deleted_at IS NULL AND project_id = ANY(sqlc.arg(project_ids)::uuid[])
      AND (NOT sqlc.arg(own_only)::boolean OR r.issue_created_by_id = sqlc.arg(actor_id)::uuid)
)
SELECT encode(sha256(convert_to(coalesce(string_agg(area::text || ':' || mark, ',' ORDER BY area, id), ''), 'UTF8')), 'hex')::text AS stamp
FROM affected;
