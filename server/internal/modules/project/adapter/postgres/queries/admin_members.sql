-- name: AdminProjectMemberships :many
-- A workspace guest demotion also changes ended project memberships.
-- Read the same undeleted rows for the approval and under native locks.
SELECT m.id, m.project_id, m.member_id, m.role, m.is_active, m.membership_epoch, m.updated_at,
       p.identifier, (p.archived_at IS NOT NULL)::boolean AS archived
FROM project_members m
JOIN projects p ON p.id=m.project_id AND p.workspace_id=m.workspace_id
WHERE m.workspace_id=sqlc.arg(workspace_id) AND m.member_id=sqlc.arg(member_id)
  AND (sqlc.narg(project_id)::uuid IS NULL OR m.project_id=sqlc.narg(project_id))
  AND m.deleted_at IS NULL AND p.deleted_at IS NULL
ORDER BY m.project_id;
