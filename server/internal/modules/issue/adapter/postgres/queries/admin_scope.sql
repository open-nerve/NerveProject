-- name: AdminIssueScope :one
-- Match ProjectDeletion's live rows, including archived work items. The
-- database version catches a second write at the same business time. The
-- workspace also owns unplaced drafts. Already deleted projects and their
-- outstanding cleanup jobs are not a second deletion's effects.
WITH affected AS (
    SELECT 1 AS kind, i.id, i.xmin::text::bigint AS row_version
    FROM issues i
    WHERE i.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND i.deleted_at IS NULL
      AND (NOT sqlc.arg(own_only)::boolean OR i.created_by_id = sqlc.arg(actor_id)::uuid)
    UNION ALL
    SELECT 2, d.id, d.xmin::text::bigint
    FROM draft_issues d
    WHERE d.deleted_at IS NULL AND (d.project_id = ANY(sqlc.arg(project_ids)::uuid[])
      OR (sqlc.arg(entire)::boolean AND d.project_id IS NULL AND d.workspace_id = sqlc.arg(workspace_id)::uuid))
    UNION ALL
    -- A relation may have been initiated on either side. Unlike the issue
    -- rows, its endpoint rows may already be soft-deleted. Exclude edges
    -- owned by an earlier project deletion, as RelationDeletions does.
    SELECT 3, r.id, r.xmin::text::bigint
    FROM issue_relations r
    JOIN issues a ON a.id = r.issue_id
    JOIN issues b ON b.id = r.related_issue_id
    WHERE r.deleted_at IS NULL
      AND (a.project_id = ANY(sqlc.arg(project_ids)::uuid[]) OR b.project_id = ANY(sqlc.arg(project_ids)::uuid[]))
      AND a.project_id = ANY(sqlc.arg(live_ids)::uuid[]) AND b.project_id = ANY(sqlc.arg(live_ids)::uuid[])
      AND (NOT sqlc.arg(own_only)::boolean OR a.created_by_id = sqlc.arg(actor_id)::uuid)
      AND (NOT sqlc.arg(own_only)::boolean OR b.created_by_id = sqlc.arg(actor_id)::uuid)
    UNION ALL
    SELECT 4, t.id, t.xmin::text::bigint FROM intake_issues t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 5, t.id, t.xmin::text::bigint FROM issue_assignees t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 6, t.id, t.xmin::text::bigint FROM issue_labels t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 7, t.id, t.xmin::text::bigint FROM cycle_issues t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 8, t.id, t.xmin::text::bigint FROM module_issues t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 9, t.id, t.xmin::text::bigint FROM issue_links t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 10, t.id, t.xmin::text::bigint FROM issue_subscribers t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 11, t.id, t.xmin::text::bigint FROM issue_mentions t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 12, t.id, t.xmin::text::bigint FROM issue_comments t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 13, t.id, t.xmin::text::bigint FROM issue_reactions t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 14, t.id, t.xmin::text::bigint FROM comment_reactions t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 15, t.id, t.xmin::text::bigint FROM issue_activities t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
    UNION ALL
    SELECT 16, t.id, t.xmin::text::bigint FROM issue_description_versions t
    WHERE t.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND t.deleted_at IS NULL
), numbered AS (
    -- Fixed-width identities and revisions only. Bound the aggregate size
    -- per group rather than building a single array of the whole scope.
    SELECT (row_number() OVER (ORDER BY f.kind, f.id) - 1) / 512 AS part,
        f.kind, f.id, f.row_version
    FROM affected f
), chunks AS (
    SELECT n.part, count(*) FILTER (WHERE n.kind = 1) AS affected_count,
        sha256(string_agg(int4send(n.kind) || uuid_send(n.id) || int8send(n.row_version),
            ''::bytea ORDER BY n.kind, n.id)) AS signature
    FROM numbered n GROUP BY n.part
)
SELECT coalesce(sum(c.affected_count), 0)::bigint AS issue_count,
    encode(sha256(coalesce(string_agg(c.signature, ''::bytea ORDER BY c.part), ''::bytea)), 'hex')::text AS stamp
FROM chunks c;

-- name: LockAdminIssueScope :one
-- Subscriptions lock only ShareIssue, not the project. After the parent
-- locks, take conflicting locks in issue ID order before assets and guards.
-- AdminIssueScope must run as a separate statement for a fresh snapshot.
SELECT count(*)::bigint FROM (
    SELECT i.id FROM issues i
    WHERE i.project_id = ANY(sqlc.arg(project_ids)::uuid[]) AND i.deleted_at IS NULL
      AND (NOT sqlc.arg(own_only)::boolean OR i.created_by_id = sqlc.arg(actor_id)::uuid)
    ORDER BY i.id FOR NO KEY UPDATE
) locked;
