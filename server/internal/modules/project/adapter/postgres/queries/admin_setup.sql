-- name: ProjectNameTaken :one
-- Same uniqueness domain as projects_workspace_id_name_key. A successful
-- check is advisory and never reserves a name.
SELECT EXISTS(SELECT 1 FROM projects WHERE workspace_id=sqlc.arg(workspace_id)
  AND name=sqlc.arg(name) AND deleted_at IS NULL)::boolean AS taken;

-- name: AdminProjectMembers :many
-- Include ended rows. Project deletion terminates their generations too.
SELECT member_id,role,is_active,membership_epoch FROM project_members
 WHERE project_id=sqlc.arg(project_id) AND deleted_at IS NULL ORDER BY member_id;
