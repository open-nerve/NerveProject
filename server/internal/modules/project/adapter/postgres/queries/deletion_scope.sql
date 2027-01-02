-- name: DeletionScopeStamp :one
-- The deletion owner has locked the parent before rechecking these facts.
-- Hash identities in stable order. Never return personal rows or contents.
WITH affected AS (
    SELECT 1 AS area, id, id::text || ':' || xmin::text AS mark FROM project_members
    WHERE deleted_at IS NULL AND project_id = ANY(sqlc.arg(project_ids)::uuid[])
    UNION ALL
    SELECT 2 AS area, id, id::text || ':' || xmin::text AS mark FROM states
    WHERE deleted_at IS NULL AND project_id = ANY(sqlc.arg(project_ids)::uuid[])
    UNION ALL
    SELECT 3 AS area, id, id::text || ':' || xmin::text AS mark FROM labels
    WHERE deleted_at IS NULL AND project_id = ANY(sqlc.arg(project_ids)::uuid[])
    UNION ALL
    SELECT 4 AS area, id, id::text AS mark FROM project_user_properties
    WHERE deleted_at IS NULL AND project_id = ANY(sqlc.arg(project_ids)::uuid[])
)
SELECT encode(sha256(convert_to(coalesce(string_agg(area::text || ':' || mark, ',' ORDER BY area, id), ''), 'UTF8')), 'hex')::text AS stamp
FROM affected;
