-- name: DeleteProjectIssueRows :many
-- The deletion of a project's work-item side (M4 design 3.6), the work items' table: a batch of the project's
-- undeleted rows after the id `after`, in id order, locked FOR NO KEY UPDATE as they come and soft-deleted at the
-- moment and by the account given (convention 5: two batches over the same rows take them in one order). The caller
-- runs the tables' statements in the global order (3.5) and, for each table, again from the batch's greatest id until
-- a batch finds none (a row deleted while the batch waits for it is passed over and the next one taken; each batch
-- reads a new snapshot). The primary key's index serves the id order and the bound. It returns the ids it deleted.
-- The locked rows are a MATERIALIZED CTE, read once: an IN subquery the plan rescans locks again on each scan, passing
-- over the rows this statement deleted, so it deletes past its batch (M7-M8-05).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issues r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issues AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectIntakeRows :many
-- DeleteProjectIssueRows' batch, of the work items' intake rows (M7 P2a spec 2.10).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM intake_issues r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE intake_issues AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectAssigneeRows :many
-- DeleteProjectIssueRows' batch, of the work items' assignees.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_assignees r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_assignees AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectLabelRows :many
-- DeleteProjectIssueRows' batch, of the work items' labels.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_labels r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_labels AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectCycleRows :many
-- DeleteProjectIssueRows' batch, of the work items' cycle memberships (M6 P3a spec 2.5).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM cycle_issues r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE cycle_issues AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectModuleRows :many
-- DeleteProjectIssueRows' batch, of the work items' module memberships (M6 P3a spec 2.5).
WITH locked AS MATERIALIZED (
    SELECT r.id FROM module_issues r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE module_issues AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectLinkRows :many
-- DeleteProjectIssueRows' batch, of the work items' links.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_links r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_links AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectSubscriberRows :many
-- DeleteProjectIssueRows' batch, of the work items' subscribers.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_subscribers r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_subscribers AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectCommentRows :many
-- DeleteProjectIssueRows' batch, of the work items' comments.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_comments r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_comments AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectReactionRows :many
-- DeleteProjectIssueRows' batch, of the work items' reactions.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_reactions r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_reactions AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectCommentReactionRows :many
-- DeleteProjectIssueRows' batch, of the reactions to the work items' comments.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM comment_reactions r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE comment_reactions AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectActivityRows :many
-- DeleteProjectIssueRows' batch, of the work items' activity.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_activities r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_activities AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectMentionRows :many
-- DeleteProjectIssueRows' batch, of the work items' mentions.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_mentions r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_mentions AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectDescriptionVersionRows :many
-- DeleteProjectIssueRows' batch, of the work items' description versions.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM issue_description_versions r
    WHERE r.project_id = sqlc.arg(parent_id) AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE issue_description_versions AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteProjectDraftRows :many
-- Drafts precede issues in the shared table order; only live drafts are stamped.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM draft_issues r
    WHERE r.project_id = sqlc.arg(parent_id)::uuid AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE draft_issues AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;

-- name: DeleteWorkspaceDraftRows :many
-- Project drafts are handled by their project's cascade; preserve old deletions.
WITH locked AS MATERIALIZED (
    SELECT r.id FROM draft_issues r
    WHERE r.workspace_id = sqlc.arg(parent_id) AND r.project_id IS NULL AND r.deleted_at IS NULL AND r.id > sqlc.arg(after)::uuid
    ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE
)
UPDATE draft_issues AS t
SET deleted_at = sqlc.arg(at)::timestamptz, updated_at = sqlc.arg(at), updated_by_id = sqlc.arg(deleted_by)::uuid
FROM locked
WHERE t.id = locked.id
RETURNING t.id;
