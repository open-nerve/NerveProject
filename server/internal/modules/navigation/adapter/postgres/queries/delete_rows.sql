-- name: DeleteProjectViews :many
-- The deletion of a deleted project's views (P3b spec 2.7): a batch of its undeleted views after the id `after`, in id
-- order, locked FOR NO KEY UPDATE as they come and soft-deleted at the moment and by the account of the project's
-- deletion. The caller runs it again from the batch's greatest id until a batch finds none (a view deleted while the
-- batch waits for it is passed over; each batch reads a new snapshot). The locked rows are a MATERIALIZED CTE, read
-- once, as the issue module's DeleteProjectIssueRows says why (M7-M8-05).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_views r
    WHERE r.project_id = sqlc.arg(parent_id)::uuid AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_views AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteWorkspaceViews :many
-- DeleteProjectViews' batch, of a deleted workspace's own views, those without a project: its projects' views are
-- their projects' deletions'.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_views r
    WHERE r.workspace_id = sqlc.arg(parent_id) AND r.project_id IS NULL AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_views AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectFavorites :many
-- The deletion of a deleted project's favorites (P3c spec 2.6, R11): DeleteProjectViews' batch, of every account's
-- favorites whose project is it (the project's own, its cycles', modules' and views'). No folder has a project, so the
-- batch locks item rows alone, in id order (spec 2.8); a folder of the workspace holding one stays.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM user_favorites r
    WHERE r.project_id = sqlc.arg(parent_id)::uuid AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE user_favorites AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectRecentVisits :many
-- The deletion of a deleted project's recent visits (P3d spec 2.6): DeleteProjectViews' batch, of every account's
-- visits whose project is it, of the project and of its work items, locked in id order (spec 2.8). A visit deleted
-- before, as a work item's deletion deletes its visits at its own moment by its own actor, is passed over and keeps
-- that deletion. Every visit is in a project: a workspace's deletion deletes its visits through its projects'.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM user_recent_visits r
    WHERE r.project_id = sqlc.arg(parent_id)::uuid AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE user_recent_visits AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteWorkspaceFavoriteFolders :many
-- DeleteProjectFavorites' batch, of a deleted workspace's folders: the first of its own favorites, those without a
-- project, since the total order of favorite rows has the folder rows before the item rows (spec 2.8).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM user_favorites r
    WHERE r.workspace_id = sqlc.arg(parent_id) AND r.project_id IS NULL AND r.entity_type = 'folder' AND r.deleted_at IS NULL
        AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE user_favorites AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteWorkspaceFavoriteItems :many
-- DeleteProjectFavorites' batch, of a deleted workspace's own favorites that are no folders (its views'), after its
-- folders. Its projects' favorites are their projects' deletions', a folder's among them.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM user_favorites r
    WHERE r.workspace_id = sqlc.arg(parent_id) AND r.project_id IS NULL AND r.entity_type <> 'folder' AND r.deleted_at IS NULL
        AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE user_favorites AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;
