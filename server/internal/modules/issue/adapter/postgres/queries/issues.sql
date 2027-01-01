-- name: GreatestSortOrder :one
-- The greatest sort order of the project's undeleted work items in the state, archived ones too; no row when it has
-- none: a new work item's place after them (M4 design 3.7). Read under the project's FOR NO KEY UPDATE, which every
-- write of a work item holds, so it stays as read until the write commits (3.5).
SELECT sort_order
FROM issues
WHERE project_id = sqlc.arg(project_id) AND state_id = sqlc.arg(state_id) AND deleted_at IS NULL
ORDER BY sort_order DESC
LIMIT 1;

-- name: InsertIssue :exec
-- createIssue's work item (M4 design 3.5), under the project's FOR NO KEY UPDATE; created and last changed at the
-- moment and by the account given. Description values are explicit, including nullable legacy text.
INSERT INTO issues (id, workspace_id, project_id, state_id, name, priority, start_date, target_date, parent_id, sequence_id,
                    sort_order, completed_at, description_html, description_stripped, created_by_id, updated_by_id,
                    created_at, updated_at)
VALUES (sqlc.arg(id), sqlc.arg(workspace_id), sqlc.arg(project_id), sqlc.arg(state_id), sqlc.arg(name), sqlc.arg(priority),
        sqlc.narg(start_date), sqlc.narg(target_date), sqlc.narg(parent_id), sqlc.arg(sequence_id), sqlc.arg(sort_order),
        sqlc.narg(completed_at), sqlc.arg(description_html), sqlc.narg(description_stripped), sqlc.arg(by)::uuid, sqlc.arg(by),
        sqlc.arg(at)::timestamptz, sqlc.arg(at));

-- name: InsertAssignees :exec
-- A work item's new assignees' rows, one statement: ids[i] the row of assignee_ids[i], in the order given (the
-- accounts' id order, convention 5's second half), at the moment and by the account given.
INSERT INTO issue_assignees (id, workspace_id, project_id, issue_id, assignee_id, created_by_id, updated_by_id, created_at,
                             updated_at)
SELECT unnest(sqlc.arg(ids)::uuid[]), sqlc.arg(workspace_id), sqlc.arg(project_id), sqlc.arg(issue_id),
       unnest(sqlc.arg(assignee_ids)::uuid[]), sqlc.arg(by)::uuid, sqlc.arg(by), sqlc.arg(at)::timestamptz, sqlc.arg(at);

-- name: InsertLabels :exec
-- A work item's new labels' rows, one statement, as InsertAssignees.
INSERT INTO issue_labels (id, workspace_id, project_id, issue_id, label_id, created_by_id, updated_by_id, created_at, updated_at)
SELECT unnest(sqlc.arg(ids)::uuid[]), sqlc.arg(workspace_id), sqlc.arg(project_id), sqlc.arg(issue_id),
       unnest(sqlc.arg(label_ids)::uuid[]), sqlc.arg(by)::uuid, sqlc.arg(by), sqlc.arg(at)::timestamptz, sqlc.arg(at);

-- name: InsertSubscribers :execrows
-- A work item's new subscribers' rows, one statement, as InsertAssignees; an account that already subscribes to it, or
-- that the accounts name twice, is subscribed once: the partial unique key skips the row (M4 design 3.12).
-- The lock order of these rows (M7 P1a spec 2.4): every path that writes them locks the work item's row first. A
-- creation's work item is a new row; a comment's write marks it changed (MarkChanged), an update writes it
-- (UpdateIssue), a deletion deletes it (DeleteIssueRows), each an UPDATE of issues, under the project's FOR NO KEY
-- UPDATE; subscribeIssue and unsubscribeIssue take the work item's row FOR SHARE (ShareIssue), and no project lock, then
-- write the row (here, RemoveSubscriber). A project's or workspace's deletion writes them in batches once its work items
-- are deleted (DeleteProjectIssueRows before DeleteProjectSubscriberRows). So no two writes of these rows lock in
-- opposite orders. A new path that writes these rows must lock the work item's row first too.
INSERT INTO issue_subscribers (id, workspace_id, project_id, issue_id, subscriber_id, created_by_id, updated_by_id, created_at,
                               updated_at)
SELECT unnest(sqlc.arg(ids)::uuid[]), sqlc.arg(workspace_id), sqlc.arg(project_id), sqlc.arg(issue_id),
       unnest(sqlc.arg(subscriber_ids)::uuid[]), sqlc.arg(by)::uuid, sqlc.arg(by), sqlc.arg(at)::timestamptz, sqlc.arg(at)
ON CONFLICT (issue_id, subscriber_id) WHERE deleted_at IS NULL DO NOTHING;

-- name: InsertActivities :exec
-- Rows of work items' activity (M4 design 3.13), one statement, each array with an element per row, in the order given:
-- each row's actor, who also creates it, at its moment. The arrays hold no NULL: a row on no field has the empty text
-- here, no id and no actor the zero id, NULL in the row; its values, which may be empty texts, say whether they are there.
INSERT INTO issue_activities (id, workspace_id, project_id, issue_id, verb, field, old_value, new_value, old_identifier,
                              new_identifier, comment, actor_id, created_by_id, updated_by_id, created_at, updated_at)
SELECT a.id, a.workspace_id, a.project_id, a.issue_id, a.verb, nullif(a.field, ''),
       CASE WHEN a.has_old_value THEN a.old_value END, CASE WHEN a.has_new_value THEN a.new_value END,
       nullif(a.old_identifier, '00000000-0000-0000-0000-000000000000'::uuid),
       nullif(a.new_identifier, '00000000-0000-0000-0000-000000000000'::uuid), a.comment, p.id, p.id, p.id, a.at, a.at
FROM ROWS FROM (unnest(sqlc.arg(ids)::uuid[]), unnest(sqlc.arg(workspace_ids)::uuid[]), unnest(sqlc.arg(project_ids)::uuid[]),
                unnest(sqlc.arg(issue_ids)::uuid[]), unnest(sqlc.arg(verbs)::text[]), unnest(sqlc.arg(fields)::text[]),
                unnest(sqlc.arg(have_old_values)::boolean[]), unnest(sqlc.arg(old_values)::text[]),
                unnest(sqlc.arg(have_new_values)::boolean[]), unnest(sqlc.arg(new_values)::text[]),
                unnest(sqlc.arg(old_identifiers)::uuid[]), unnest(sqlc.arg(new_identifiers)::uuid[]),
                unnest(sqlc.arg(comments)::text[]), unnest(sqlc.arg(actor_ids)::uuid[]), unnest(sqlc.arg(ats)::timestamptz[]))
         AS a(id, workspace_id, project_id, issue_id, verb, field, has_old_value, old_value, has_new_value, new_value, old_identifier,
              new_identifier, comment, actor_id, at),
     LATERAL (SELECT nullif(a.actor_id, '00000000-0000-0000-0000-000000000000'::uuid) AS id) AS p;

-- name: GetIssue :one
-- The undeleted work item, archived or not, as the API shows it (M4 design 5.2): with the accounts of its undeleted
-- assignees' rows and the labels of its undeleted labels' rows, in the accounts' and the labels' id order, NULL for
-- none; an assignee who left the project is still one (3.6). With the cycle of its undeleted cycle row, one at most
-- (cycle_issues_issue_id_key), and the modules of its undeleted modules' rows, in their id order, NULL for none;
-- archived cycles and modules too (M6 P3a spec 2.3). With its
-- undeleted intake row's status, time and target, NULL for none (M7 P2a spec 2.3): the condition is in the ON, so the
-- join stays a left join and intake_issues_issue_id_key, one undeleted row a work item at most, serves it. GetIssues
-- reads the same columns, so its rows convert to this one's.
SELECT i.id, i.workspace_id, i.project_id, i.sequence_id, i.name, i.description_html, i.description_stripped,
       i.state_id, i.priority, i.start_date, i.target_date, i.parent_id, i.sort_order, i.completed_at, i.archived_at, i.created_by_id, i.updated_by_id, i.created_at, i.updated_at,
       (SELECT array_agg(a.assignee_id ORDER BY a.assignee_id) FROM issue_assignees a
        WHERE a.issue_id = i.id AND a.deleted_at IS NULL)::uuid[] AS assignee_ids,
       (SELECT array_agg(l.label_id ORDER BY l.label_id) FROM issue_labels l
        WHERE l.issue_id = i.id AND l.deleted_at IS NULL)::uuid[] AS label_ids,
       ci.cycle_id,
       (SELECT array_agg(m.module_id ORDER BY m.module_id) FROM module_issues m
        WHERE m.issue_id = i.id AND m.deleted_at IS NULL)::uuid[] AS module_ids,
       (SELECT count(*) FROM issue_links l WHERE l.issue_id=i.id AND l.deleted_at IS NULL)::bigint AS link_count,
       ii.status AS intake_status, ii.snoozed_till AS intake_snoozed_till, ii.duplicate_to_id AS intake_duplicate_to_id
FROM issues i LEFT JOIN cycle_issues ci ON ci.issue_id = i.id AND ci.deleted_at IS NULL
     LEFT JOIN intake_issues ii ON ii.issue_id = i.id AND ii.deleted_at IS NULL
WHERE i.id = sqlc.arg(id) AND i.deleted_at IS NULL;

-- name: GetIssues :many
-- The undeleted work items among ids, archived or not, each as GetIssue reads it, in id order (M4 design 3.4, 3.9), in a
-- write's transaction, under its project's lock, or without a lock.
SELECT i.id, i.workspace_id, i.project_id, i.sequence_id, i.name, i.description_html, i.description_stripped,
       i.state_id, i.priority, i.start_date, i.target_date, i.parent_id, i.sort_order, i.completed_at, i.archived_at, i.created_by_id, i.updated_by_id, i.created_at, i.updated_at,
       (SELECT array_agg(a.assignee_id ORDER BY a.assignee_id) FROM issue_assignees a
        WHERE a.issue_id = i.id AND a.deleted_at IS NULL)::uuid[] AS assignee_ids,
       (SELECT array_agg(l.label_id ORDER BY l.label_id) FROM issue_labels l
        WHERE l.issue_id = i.id AND l.deleted_at IS NULL)::uuid[] AS label_ids,
       ci.cycle_id,
       (SELECT array_agg(m.module_id ORDER BY m.module_id) FROM module_issues m
        WHERE m.issue_id = i.id AND m.deleted_at IS NULL)::uuid[] AS module_ids,
       (SELECT count(*) FROM issue_links l WHERE l.issue_id=i.id AND l.deleted_at IS NULL)::bigint AS link_count,
       ii.status AS intake_status, ii.snoozed_till AS intake_snoozed_till, ii.duplicate_to_id AS intake_duplicate_to_id
FROM issues i LEFT JOIN cycle_issues ci ON ci.issue_id = i.id AND ci.deleted_at IS NULL
     LEFT JOIN intake_issues ii ON ii.issue_id = i.id AND ii.deleted_at IS NULL
WHERE i.id = ANY (sqlc.arg(ids)::uuid[]) AND i.deleted_at IS NULL
ORDER BY i.id;

-- name: UnfilteredIssueSummaries :many
-- The undeleted work items among ids, archived or not, as a list shows them, in id order: GetIssues without the
-- description, up to half a million characters a work item, and the intake row, which no list shows. A relation's other
-- ends, and the sub-items and relations a write answers. Unfiltered: another's work items too, whoever asks; the use
-- case asks the guest rule of each. SubIssues reads the same columns, so its rows convert to this one's.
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
WHERE i.id = ANY (sqlc.arg(ids)::uuid[]) AND i.deleted_at IS NULL
ORDER BY i.id;

-- name: IssueByNumber :one
-- The id of the project's undeleted work item, archived or not, of the number: getIssueByIdentifier's (M4 design 3.7),
-- read without a lock. A number is its project's once (issues_project_id_sequence_id_key), deleted work items' too.
SELECT id
FROM issues
WHERE project_id = sqlc.arg(project_id) AND sequence_id = sqlc.arg(sequence_id) AND deleted_at IS NULL;
