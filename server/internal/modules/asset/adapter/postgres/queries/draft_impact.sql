-- name: DraftRemovalEffects :many
-- This is DeleteDraftAssets' complete footprint, including pending files
-- and a late deletion stamp the native cleanup still brings forward.
SELECT id, user_id, workspace_id, project_id, storage_revision, bound_at, is_uploaded
FROM file_assets WHERE draft_issue_id = sqlc.arg(draft_id)::uuid
  AND (deleted_at IS NULL OR deleted_at > sqlc.arg(at))
ORDER BY id;

-- name: LockDraftRemovalEffects :many
SELECT id FROM file_assets WHERE draft_issue_id = sqlc.arg(draft_id)::uuid
  AND (deleted_at IS NULL OR deleted_at > sqlc.arg(at))
ORDER BY id FOR UPDATE;
