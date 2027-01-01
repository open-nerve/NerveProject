-- name: HavePermissionGuards :one
-- A batch may take ordered row locks only if it need not INSERT a later
-- key ahead of an earlier existing one. This read takes no row locks.
SELECT count(*) = cardinality(sqlc.arg(user_ids)::uuid[]) AS complete
FROM workspace_permission_guards
WHERE workspace_id = sqlc.arg(workspace_id)::uuid AND user_id = ANY(sqlc.arg(user_ids)::uuid[]);

-- name: EnsurePermissionGuard :exec
-- First use can wait on another INSERT. Always lock the resulting row
-- again with a fresh statement snapshot at READ COMMITTED.
INSERT INTO workspace_permission_guards (workspace_id, user_id)
VALUES (sqlc.arg(workspace_id)::uuid, sqlc.arg(user_id)::uuid)
ON CONFLICT (workspace_id, user_id) DO NOTHING;

-- name: SharePermissionGuards :many
SELECT user_id FROM workspace_permission_guards
WHERE workspace_id = sqlc.arg(workspace_id) AND user_id = ANY(sqlc.arg(user_ids)::uuid[])
ORDER BY user_id FOR SHARE;

-- name: LockPermissionGuards :many
SELECT user_id FROM workspace_permission_guards
WHERE workspace_id = sqlc.arg(workspace_id) AND user_id = ANY(sqlc.arg(user_ids)::uuid[])
ORDER BY user_id FOR UPDATE;

-- name: OAuthMembership :one
SELECT w.id AS workspace_id, w.name, w.slug, m.role, m.membership_epoch
FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
WHERE m.workspace_id = sqlc.arg(workspace_id) AND m.member_id = sqlc.arg(user_id)
  AND m.is_active AND m.deleted_at IS NULL AND w.deleted_at IS NULL;

-- name: OAuthWorkspaces :many
SELECT w.id AS workspace_id, w.name, w.slug, m.role, m.membership_epoch
FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
WHERE m.member_id = sqlc.arg(user_id) AND m.is_active AND m.deleted_at IS NULL AND w.deleted_at IS NULL
ORDER BY w.id;

-- name: PermissionUsersForWorkspace :many
SELECT member_id FROM workspace_members WHERE workspace_id = sqlc.arg(workspace_id)
  AND deleted_at IS NULL ORDER BY member_id;
