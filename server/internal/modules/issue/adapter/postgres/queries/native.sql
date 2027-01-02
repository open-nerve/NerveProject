-- name: LockNativeIssues :many
-- Follow the same ascending row order as SetParents and MarkChanged.
SELECT id FROM issues
WHERE id = ANY(sqlc.arg(issue_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id FOR NO KEY UPDATE;

-- name: NativeTree :many
-- Check the host project as well as the guest rule. The caller compares
-- cardinality with the unfiltered deletion footprint, including archives.
SELECT i.id, i.parent_id, i.updated_at, i.archived_at
FROM issues i
WHERE i.id = ANY(sqlc.arg(issue_ids)::uuid[]) AND i.deleted_at IS NULL
  AND i.project_id = sqlc.arg(project_id)::uuid
  AND (NOT sqlc.arg(own_only)::boolean OR i.created_by_id = sqlc.arg(actor_id)::uuid)
ORDER BY i.id;

-- name: NativeRelations :many
-- Endpoints only. Resolve locations in one batch and authorize both
-- projects before treating an edge as a visible effect of deletion.
SELECT r.id, r.issue_id, r.related_issue_id
FROM issue_relations r
WHERE (r.issue_id = ANY(sqlc.arg(issue_ids)::uuid[]) OR r.related_issue_id = ANY(sqlc.arg(issue_ids)::uuid[]))
  AND r.deleted_at IS NULL
ORDER BY r.id;
