-- name: LockNativeIssues :many
-- Follow the same ascending row order as SetParents and MarkChanged.
SELECT id FROM issues
WHERE id = ANY(sqlc.arg(issue_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id FOR NO KEY UPDATE;

-- name: NativeTree :many
SELECT id, parent_id, updated_at, archived_at
FROM issues
WHERE id = ANY(sqlc.arg(issue_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id;

-- name: NativeRelations :many
SELECT r.id, r.issue_id, r.related_issue_id, i.project_id, j.project_id AS related_project_id
FROM issue_relations r
JOIN issues i ON i.id = r.issue_id
JOIN issues j ON j.id = r.related_issue_id
WHERE (r.issue_id = ANY(sqlc.arg(issue_ids)::uuid[]) OR r.related_issue_id = ANY(sqlc.arg(issue_ids)::uuid[]))
  AND r.deleted_at IS NULL
ORDER BY r.id;
