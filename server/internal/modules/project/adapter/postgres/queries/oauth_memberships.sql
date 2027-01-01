-- name: OAuthProjects :many
SELECT p.id AS project_id, p.name, p.identifier, p.created_at, (p.archived_at IS NOT NULL)::boolean AS archived,
       p.guest_view_all_features, p.cycle_view, p.module_view, p.issue_views_view, p.intake_view,
       m.role, m.membership_epoch
FROM projects p JOIN project_members m ON m.project_id = p.id AND m.workspace_id = p.workspace_id
WHERE p.workspace_id = sqlc.arg(workspace_id) AND m.member_id = sqlc.arg(user_id)
  AND m.is_active AND m.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY p.id;

-- name: OAuthVisibleProjects :many
-- Metadata only. Even a workspace administrator without a membership
-- does not acquire a project role or a work item grant here.
SELECT p.id AS project_id, p.name, p.identifier, p.created_at, (p.archived_at IS NOT NULL)::boolean AS archived
FROM projects p WHERE p.workspace_id = sqlc.arg(workspace_id) AND p.deleted_at IS NULL
  AND (sqlc.arg(sees_all)::boolean OR (sqlc.arg(sees_public)::boolean AND p.network = 2))
  AND NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id
                  AND m.member_id = sqlc.arg(user_id) AND m.is_active AND m.deleted_at IS NULL)
ORDER BY p.id;

-- name: PermissionUsersForProject :many
SELECT member_id FROM project_members WHERE project_id = sqlc.arg(project_id)
  AND deleted_at IS NULL ORDER BY member_id;
