-- name: SubIssueCounts :many
-- For each of the work items ids that has any, the number of its undeleted, unarchived direct sub-items, and of those
-- those a caller who sees only his own is shown (the guest rule, domain.HiddenFrom; M4 design 3.9): a work item's
-- sub_issues_count as its reader sees it, whichever his grant on its project makes him. Read without a lock,
-- or under the project's lock of the write that answers. issues_parent_id_idx serves it.
SELECT c.parent_id::uuid AS parent_id, count(*)::int AS all_count,
       (count(*) FILTER (WHERE (NOT true OR c.created_by_id = sqlc.arg(actor_id)::uuid)))::int AS own_count
FROM issues c
WHERE c.parent_id = ANY (sqlc.arg(ids)::uuid[]) AND c.deleted_at IS NULL AND c.archived_at IS NULL
GROUP BY c.parent_id;

-- name: SubIssues :many
-- The undeleted, unarchived work items directly under the work item parent_id, each as UnfilteredIssueSummaries reads
-- it, those the caller created alone when he sees only his own, in the order of their creation (M4 design 3.4, 3.9):
-- listSubIssues', read without a lock. issues_parent_id_idx serves it.
SELECT i.id, i.workspace_id, i.project_id, i.sequence_id, i.name, i.state_id, i.priority, i.start_date, i.target_date, i.parent_id,
       i.sort_order, i.completed_at, i.archived_at, i.created_by_id, i.updated_by_id, i.created_at, i.updated_at,
       (SELECT array_agg(a.assignee_id ORDER BY a.assignee_id) FROM issue_assignees a
        WHERE a.issue_id = i.id AND a.deleted_at IS NULL)::uuid[] AS assignee_ids,
       (SELECT array_agg(l.label_id ORDER BY l.label_id) FROM issue_labels l
        WHERE l.issue_id = i.id AND l.deleted_at IS NULL)::uuid[] AS label_ids,
       ci.cycle_id,
       (SELECT array_agg(m.module_id ORDER BY m.module_id) FROM module_issues m
        WHERE m.issue_id = i.id AND m.deleted_at IS NULL)::uuid[] AS module_ids,
       (SELECT count(*) FROM issue_links l WHERE l.issue_id=i.id AND l.deleted_at IS NULL)::bigint AS link_count
FROM issues i LEFT JOIN cycle_issues ci ON ci.issue_id = i.id AND ci.deleted_at IS NULL
WHERE i.parent_id = sqlc.arg(parent_id)::uuid AND i.deleted_at IS NULL AND i.archived_at IS NULL
  AND (NOT sqlc.arg(own_only)::boolean OR i.created_by_id = sqlc.arg(actor_id)::uuid)
ORDER BY i.created_at, i.id;

-- name: SetParents :execrows
-- addSubIssues' work items put under their parent (M4 design 3.9), each last changed at the moment and by the account
-- given; the undeleted ones among ids. Under the project's FOR NO KEY UPDATE, which every write of the project's work
-- items holds (3.5): one statement in scan order (convention 5).
UPDATE issues
SET parent_id = sqlc.arg(parent_id)::uuid, updated_by_id = sqlc.arg(by)::uuid, updated_at = sqlc.arg(at)
WHERE id = ANY (sqlc.arg(ids)::uuid[]) AND deleted_at IS NULL;
