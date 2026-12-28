-- name: DeleteProjectCycles :many
-- The deletion of a deleted project's planning rows, a step per table (M6 P1 spec 2.4, P2 spec 2.4 and R16), here its
-- cycles: a batch of the project's undeleted rows after the id `after`, in id order, locked FOR NO KEY UPDATE as they
-- come and soft-deleted at the moment and by the account given. The caller runs it again from the batch's greatest id
-- until a batch finds none (a row deleted while the batch waits for it is passed over; each batch reads a new
-- snapshot). The primary key's index serves the order and bound. The locked rows are a MATERIALIZED CTE, read once, as
-- the issue module's DeleteProjectIssueRows says why (M7-M8-05).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM cycles r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE cycles AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectModules :many
-- DeleteProjectCycles' batch, of the project's modules, archived ones too.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM modules r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE modules AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectModuleMembers :many
-- DeleteProjectCycles' batch, of the project's modules' members.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM module_members r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE module_members AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectModuleLinks :many
-- DeleteProjectCycles' batch, of the project's modules' links.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM module_links r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE module_links AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectCycleUserProperties :many
-- DeleteProjectCycles' batch, of the account's display settings of the project's cycles' pages (M6/P3b spec 2.5).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM cycle_user_properties r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE cycle_user_properties AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectModuleUserProperties :many
-- DeleteProjectCycles' batch, of the account's display settings of the project's modules' pages.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM module_user_properties r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE module_user_properties AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;
