-- name: NativeAssets :many
-- Cover every row affected by DeleteIssueAssets or DeleteCommentAssets,
-- including pending preparations and unpublished files. Keep locators private.
SELECT id, workspace_id, project_id, issue_id, comment_id, storage_revision, bound_at
FROM file_assets
WHERE (issue_id = ANY(sqlc.arg(issue_ids)::uuid[]) OR comment_id = sqlc.narg(comment_id)::uuid)
  AND (deleted_at IS NULL OR deleted_at > sqlc.arg(at))
ORDER BY id;

-- name: LockNativeAssets :many
SELECT id FROM file_assets
WHERE (issue_id = ANY(sqlc.arg(issue_ids)::uuid[]) OR comment_id = sqlc.narg(comment_id)::uuid)
  AND (deleted_at IS NULL OR deleted_at > sqlc.arg(at))
ORDER BY id FOR UPDATE;
