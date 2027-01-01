-- name: DeletionScopeStamp :one
-- The deletion owner has locked the parent before rechecking these facts.
-- Hash identities in stable order. Never return personal rows or contents.
WITH affected AS (
    SELECT 1 AS area, id, id::text || ':' || xmin::text AS mark FROM workspace_members
    WHERE deleted_at IS NULL AND workspace_id = sqlc.arg(workspace_id)::uuid
    UNION ALL
    SELECT 2 AS area, id, id::text || ':' || xmin::text AS mark FROM workspace_member_invites
    WHERE deleted_at IS NULL AND workspace_id = sqlc.arg(workspace_id)::uuid
    UNION ALL
    SELECT 3 AS area, id, id::text AS mark FROM workspace_user_properties
    WHERE deleted_at IS NULL AND workspace_id = sqlc.arg(workspace_id)::uuid
)
SELECT encode(sha256(convert_to(coalesce(string_agg(area::text || ':' || mark, ',' ORDER BY area, id), ''), 'UTF8')), 'hex')::text AS stamp
FROM affected;
