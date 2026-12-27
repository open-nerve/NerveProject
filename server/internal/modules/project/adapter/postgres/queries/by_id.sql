-- name: FindProjects :many
-- The undeleted projects among ids, archived or not. This and the two below, which lock what they read, are for every
-- module that names a project by its id, and answer the same columns, a project's facts (app.ProjectFacts): a fact
-- another module comes to need is one more column in each of the three, not a statement of its own. This one takes no
-- lock: it is what a read decides on, and what a write reads first, to lock the workspace before the project (M3 design
-- 3.6 convention 2).
SELECT id, workspace_id, identifier, (archived_at IS NOT NULL)::boolean AS archived, timezone, default_assignee_id,
       archive_in, cycle_view, module_view, issue_views_view, intake_view
FROM projects
WHERE id = ANY (sqlc.arg(ids)::uuid[]) AND deleted_at IS NULL;

-- name: LockProjects :many
-- FOR NO KEY UPDATE, their workspaces' rows not locked: the parent lock of a write that changes a project's row or its
-- memberships (M3 design 3.6 convention 2), and of a write on its work items, cycles or modules (M4 design 3.5, M6
-- design 6). It waits for another such lock and for FOR SHARE, not for a foreign key's FOR KEY SHARE. The lock is taken
-- as the sorted rows come, so the order is the ids' (convention 7; S5 E4). After a wait, Postgres evaluates deleted_at
-- IS NULL again on the row's newest version: a project deleted meanwhile is left out, and a toggle is as it is now.
SELECT id, workspace_id, identifier, (archived_at IS NOT NULL)::boolean AS archived, timezone, default_assignee_id,
       archive_in, cycle_view, module_view, issue_views_view, intake_view
FROM projects
WHERE id = ANY (sqlc.arg(ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id
FOR NO KEY UPDATE;

-- name: ShareProjects :many
-- FOR SHARE, their workspaces' rows not locked: the parent lock of a write under a project that leaves its row and its
-- memberships as they are, as a change of one's own display settings, a view's and a draft's (M3 design 3.6, M6 P3b spec
-- R6, M7 P3b spec 2.6). It waits for LockProjects', not for another FOR SHARE; otherwise as LockProjects.
SELECT id, workspace_id, identifier, (archived_at IS NOT NULL)::boolean AS archived, timezone, default_assignee_id,
       archive_in, cycle_view, module_view, issue_views_view, intake_view
FROM projects
WHERE id = ANY (sqlc.arg(ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id
FOR SHARE;
