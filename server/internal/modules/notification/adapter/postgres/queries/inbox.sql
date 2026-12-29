-- name: ListNotifications :many
-- A page of a caller's notifications in a workspace (M7 P1c spec 2.3, 2.5), newest first and then by id, after the
-- cursor's row when there is one: his undeleted ones of the projects he reads, which come as the paired arrays of
-- project ids and own-only flags, in an own-only project only those of the work items he created, so one of an
-- unknown creator is not selected (R2: the guest rule, in the one spelling the issue module's statements have it in,
-- of the creator the notification holds; so in the unread counts and in mark-all-read's batch); of one of the
-- senders; read, unread or both; archived ones, snoozed or not, or ones not archived, snoozed at now or not,
-- snoozed_till after now being snoozed (R6; M8 P5 spec §2.7: snoozed applies to the ones not archived alone; the
-- statement reads no clock).
-- Every condition precedes the LIMIT, which includes the caller's lookahead. An index of (receiver_id, workspace_id,
-- created_at DESC, id DESC) is walked in its order, each row's project looked up in the arrays, so nothing is sorted:
-- that of the undeleted ones, or of them the mentions', the archived ones' or the snoozed ones', which are few of a
-- long inbox and may be its oldest. The planner sees which from the filter's values, which the pool's
-- plan_cache_mode=force_custom_plan has it plan with every time, each condition being written so that its value leaves
-- of it the index's: the snoozed ones' has rows of a snoozed_till alone. The row comparison casts both parameters, or
-- sqlc types the id as a time.
SELECT n.id, n.workspace_id, n.project_id, n.issue_id, n.sender, n.triggered_by_id, n.data, n.read_at, n.archived_at, n.snoozed_till,
       n.created_at
FROM notifications n
WHERE n.receiver_id = sqlc.arg(actor_id)::uuid AND n.workspace_id = sqlc.arg(workspace_id) AND n.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM ROWS FROM (unnest(sqlc.arg(project_ids)::uuid[]), unnest(sqlc.arg(project_own)::boolean[])) AS g(project_id, own_only)
              WHERE g.project_id = n.project_id AND (NOT g.own_only OR n.issue_created_by_id = sqlc.arg(actor_id)::uuid))
  AND n.sender = ANY(sqlc.arg(senders)::text[])
  AND (sqlc.narg(read)::boolean IS NULL OR (n.read_at IS NOT NULL) = sqlc.narg(read)::boolean)
  AND (n.archived_at IS NOT NULL) = sqlc.arg(archived)::boolean
  AND (sqlc.arg(archived)::boolean OR (sqlc.arg(snoozed)::boolean AND n.snoozed_till > sqlc.arg(now)::timestamptz)
       OR (NOT sqlc.arg(snoozed)::boolean AND (n.snoozed_till IS NULL OR n.snoozed_till <= sqlc.arg(now)::timestamptz)))
  AND (NOT sqlc.arg(has_after)::boolean OR (n.created_at, n.id) < (sqlc.arg(after_at)::timestamptz, sqlc.arg(after_id)::uuid))
ORDER BY n.created_at DESC, n.id DESC
LIMIT sqlc.arg(page_limit);

-- name: CountUnreadNotifications :one
-- A caller's two unread counts in a workspace (spec 2.2, R3), one for each tab, each of the senders it is given:
-- his undeleted, unread, unarchived notifications not snoozed at now, snoozed_till at or before now being over (R6;
-- the statement reads no clock), of the projects he reads, own-only as the list (R2). It counts every one, so the
-- unread index has the rows it counts, WHERE deleted_at IS NULL AND read_at IS NULL AND archived_at IS NULL, with
-- every column named here: a column more is a visit to the table for each unread notification.
SELECT count(*) FILTER (WHERE u.sender = ANY(sqlc.arg(all_senders)::text[])) AS all_unread,
       count(*) FILTER (WHERE u.sender = ANY(sqlc.arg(mention_senders)::text[])) AS mentions_unread
FROM notifications u
WHERE u.receiver_id = sqlc.arg(actor_id)::uuid AND u.workspace_id = sqlc.arg(workspace_id) AND u.deleted_at IS NULL AND u.read_at IS NULL
  AND u.archived_at IS NULL AND (u.snoozed_till IS NULL OR u.snoozed_till <= sqlc.arg(now)::timestamptz)
  AND EXISTS (SELECT 1 FROM ROWS FROM (unnest(sqlc.arg(project_ids)::uuid[]), unnest(sqlc.arg(project_own)::boolean[])) AS g(project_id, own_only)
              WHERE g.project_id = u.project_id AND (NOT g.own_only OR u.issue_created_by_id = sqlc.arg(actor_id)::uuid));
