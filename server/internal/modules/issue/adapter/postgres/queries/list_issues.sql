-- name: ListIssues :many
-- A list in each of its shapes: ungrouped (group_by is ''), in groups
-- (sub_group_by is ''), or in the lanes of its groups. The pool plans every
-- call for the parameters it has (plan_cache_mode, platform/postgres), so a
-- CASE or a join's condition on group_by, sub_group_by or order_key is settled
-- before the plan is made: an ungrouped list has no window, sort key or join
-- of the groups in its plan.
-- Directories are paired arrays, already scoped in the same read snapshot.
-- Only the issue module's tables are read. All filters precede pagination.
WITH projects AS (
    SELECT * FROM ROWS FROM(unnest(sqlc.arg(project_ids)::uuid[]), unnest(sqlc.arg(project_own)::boolean[])) AS p(id, own_only)
), states AS (
    SELECT * FROM ROWS FROM(unnest(sqlc.arg(state_ids)::uuid[]), unnest(sqlc.arg(state_groups)::text[]), unnest(sqlc.arg(state_keys)::text[])) AS s(id, state_group, name_key)
), labels AS (
    SELECT * FROM ROWS FROM(unnest(sqlc.arg(label_ids)::uuid[]), unnest(sqlc.arg(label_keys)::text[])) AS l(id, name_key)
), assignees AS (
    SELECT * FROM ROWS FROM(unnest(sqlc.arg(assignee_ids)::uuid[]), unnest(sqlc.arg(assignee_keys)::text[])) AS a(id, name_key)
), cycle_names AS (
    SELECT * FROM ROWS FROM(unnest(sqlc.arg(cycle_ids)::uuid[]), unnest(sqlc.arg(cycle_keys)::text[])) AS c(id, name_key)
), module_names AS (
    SELECT * FROM ROWS FROM(unnest(sqlc.arg(module_ids)::uuid[]), unnest(sqlc.arg(module_keys)::text[])) AS m(id, name_key)
), attachments AS (
    -- One row an id, for the planner to know it: a list in another order then
    -- drops the join.
    SELECT a.id, min(a.attachment_count) AS attachment_count
    FROM ROWS FROM(unnest(sqlc.arg(attachment_ids)::uuid[]), unnest(sqlc.arg(attachment_counts)::bigint[])) AS a(id, attachment_count) GROUP BY a.id
), filtered AS MATERIALIZED (
    SELECT i.id, p.own_only, CASE WHEN sqlc.arg(order_key)::text='attachment_count' THEN coalesce(a.attachment_count,0) END AS attachment_count,
           i.created_at, i.updated_at, i.start_date, i.target_date, i.priority,
           -- The key a work item holds itself; expanded reads those of its relations.
           CASE sqlc.arg(group_by)::text WHEN 'state_id' THEN i.state_id::text WHEN 'state_group' THEN s.state_group WHEN 'priority' THEN i.priority::text
             WHEN 'created_by_id' THEN i.created_by_id::text WHEN 'target_date' THEN to_char(i.target_date,'YYYY-MM-DD') WHEN 'project_id' THEN i.project_id::text END AS own_group,
           CASE sqlc.arg(sub_group_by)::text WHEN 'state_id' THEN i.state_id::text WHEN 'state_group' THEN s.state_group WHEN 'priority' THEN i.priority::text
             WHEN 'created_by_id' THEN i.created_by_id::text WHEN 'target_date' THEN to_char(i.target_date,'YYYY-MM-DD') END AS own_lane,
           CASE WHEN sqlc.arg(order_key)::text='sort_order' THEN pg_catalog.float8send(i.sort_order) END AS sort_bits,
           CASE WHEN sqlc.arg(order_key)::text='sub_issues_count' THEN
               (SELECT count(*) FROM issues c WHERE c.parent_id=i.id AND c.deleted_at IS NULL AND c.archived_at IS NULL
                AND (NOT p.own_only OR c.created_by_id=sqlc.arg(actor_id)::uuid)) END AS child_count,
           CASE WHEN sqlc.arg(order_key)::text='link_count' THEN
               (SELECT count(*) FROM issue_links l WHERE l.issue_id=i.id AND l.deleted_at IS NULL) END AS link_count,
           CASE sqlc.arg(order_key)::text
             WHEN 'state_name' THEN s.name_key
             WHEN 'label_name' THEN (SELECT min(l.name_key COLLATE "C") FROM issue_labels r JOIN labels l ON l.id=r.label_id WHERE r.issue_id=i.id AND r.deleted_at IS NULL)
             WHEN 'assignee_name' THEN (SELECT min(a.name_key COLLATE "C") FROM issue_assignees r JOIN assignees a ON a.id=r.assignee_id WHERE r.issue_id=i.id AND r.deleted_at IS NULL)
             WHEN 'cycle_name' THEN (SELECT c.name_key FROM cycle_issues r JOIN cycle_names c ON c.id=r.cycle_id WHERE r.issue_id=i.id AND r.deleted_at IS NULL)
             WHEN 'module_name' THEN (SELECT min(m.name_key COLLATE "C") FROM module_issues r JOIN module_names m ON m.id=r.module_id WHERE r.issue_id=i.id AND r.deleted_at IS NULL)
           END AS k_text
    FROM issues i JOIN projects p ON p.id = i.project_id JOIN states s ON s.id = i.state_id
    LEFT JOIN attachments a ON a.id = i.id
    WHERE i.deleted_at IS NULL AND (i.archived_at IS NOT NULL) = sqlc.arg(archived)::boolean
      AND (NOT p.own_only OR i.created_by_id = sqlc.arg(actor_id)::uuid)
      AND (sqlc.arg(sub_issues)::boolean OR i.parent_id IS NULL)
      AND (coalesce(cardinality(sqlc.arg(filter_projects)::uuid[]),0)=0 OR i.project_id=ANY(sqlc.arg(filter_projects)::uuid[]))
      AND (coalesce(cardinality(sqlc.arg(filter_states)::uuid[]),0)=0 OR i.state_id=ANY(sqlc.arg(filter_states)::uuid[]))
      AND (coalesce(cardinality(sqlc.arg(filter_groups)::text[]),0)=0 OR s.state_group=ANY(sqlc.arg(filter_groups)::text[]))
      AND (coalesce(cardinality(sqlc.arg(filter_priorities)::text[]),0)=0 OR i.priority=ANY(sqlc.arg(filter_priorities)::text[]))
      AND (coalesce(cardinality(sqlc.arg(filter_creators)::uuid[]),0)=0 OR i.created_by_id=ANY(sqlc.arg(filter_creators)::uuid[]))
      AND (coalesce(cardinality(sqlc.arg(filter_mentions)::uuid[]),0)=0 OR EXISTS(SELECT 1 FROM issue_mentions m WHERE m.issue_id=i.id AND m.deleted_at IS NULL AND m.mention_id=ANY(sqlc.arg(filter_mentions)::uuid[])))
      AND (coalesce(cardinality(sqlc.arg(filter_subscribers)::uuid[]),0)=0 OR EXISTS(SELECT 1 FROM issue_subscribers s WHERE s.issue_id=i.id AND s.deleted_at IS NULL AND s.subscriber_id=ANY(sqlc.arg(filter_subscribers)::uuid[])))
      AND ((coalesce(cardinality(sqlc.arg(filter_labels)::uuid[]),0)=0 AND NOT sqlc.arg(labels_none)::boolean)
           OR EXISTS(SELECT 1 FROM issue_labels l WHERE l.issue_id=i.id AND l.deleted_at IS NULL AND l.label_id=ANY(sqlc.arg(filter_labels)::uuid[]))
           OR (sqlc.arg(labels_none)::boolean AND NOT EXISTS(SELECT 1 FROM issue_labels l WHERE l.issue_id=i.id AND l.deleted_at IS NULL)))
      AND ((coalesce(cardinality(sqlc.arg(filter_assignees)::uuid[]),0)=0 AND NOT sqlc.arg(assignees_none)::boolean)
           OR EXISTS(SELECT 1 FROM issue_assignees a WHERE a.issue_id=i.id AND a.deleted_at IS NULL AND a.assignee_id=ANY(sqlc.arg(filter_assignees)::uuid[]))
           OR (sqlc.arg(assignees_none)::boolean AND NOT EXISTS(SELECT 1 FROM issue_assignees a WHERE a.issue_id=i.id AND a.deleted_at IS NULL)))
      AND ((coalesce(cardinality(sqlc.arg(filter_cycles)::uuid[]),0)=0 AND NOT sqlc.arg(cycles_none)::boolean)
           OR EXISTS(SELECT 1 FROM cycle_issues c WHERE c.issue_id=i.id AND c.deleted_at IS NULL AND c.cycle_id=ANY(sqlc.arg(filter_cycles)::uuid[]))
           OR (sqlc.arg(cycles_none)::boolean AND NOT EXISTS(SELECT 1 FROM cycle_issues c WHERE c.issue_id=i.id AND c.deleted_at IS NULL)))
      AND ((coalesce(cardinality(sqlc.arg(filter_modules)::uuid[]),0)=0 AND NOT sqlc.arg(modules_none)::boolean)
           OR EXISTS(SELECT 1 FROM module_issues m WHERE m.issue_id=i.id AND m.deleted_at IS NULL AND m.module_id=ANY(sqlc.arg(filter_modules)::uuid[]))
           OR (sqlc.arg(modules_none)::boolean AND NOT EXISTS(SELECT 1 FROM module_issues m WHERE m.issue_id=i.id AND m.deleted_at IS NULL)))
      AND (NOT sqlc.arg(start_none)::boolean OR i.start_date IS NULL)
      AND (sqlc.narg(start_from)::date IS NULL OR i.start_date>=sqlc.narg(start_from)::date)
      AND (sqlc.narg(start_to)::date IS NULL OR i.start_date<=sqlc.narg(start_to)::date)
      AND (NOT sqlc.arg(target_none)::boolean OR i.target_date IS NULL)
      AND (sqlc.narg(target_from)::date IS NULL OR i.target_date>=sqlc.narg(target_from)::date)
      AND (sqlc.narg(target_to)::date IS NULL OR i.target_date<=sqlc.narg(target_to)::date)
      AND (sqlc.arg(relation)::text = ''
           OR (sqlc.arg(relation)::text='created' AND i.created_by_id=sqlc.narg(relation_user_id)::uuid)
           OR (sqlc.arg(relation)::text='assigned' AND EXISTS(SELECT 1 FROM issue_assignees a WHERE a.issue_id=i.id AND a.deleted_at IS NULL AND a.assignee_id=sqlc.narg(relation_user_id)::uuid))
           OR (sqlc.arg(relation)::text='subscribed' AND EXISTS(SELECT 1 FROM issue_subscribers s WHERE s.issue_id=i.id AND s.deleted_at IS NULL AND s.subscriber_id=sqlc.narg(relation_user_id)::uuid)))
), counted AS (
    -- Every row is in total, before the cursor. The window also keeps k_num a
    -- column, computed once however often it is read below.
    SELECT f.id, f.own_only, f.attachment_count, f.child_count, f.link_count, f.own_group, f.own_lane, f.k_text, count(*) OVER () AS total,
           CASE sqlc.arg(order_key)::text
             WHEN 'sort_order' THEN ((CASE WHEN get_byte(f.sort_bits,0)>=128 THEN -1 ELSE 1 END)::bigint *
                 ((get_byte(f.sort_bits,0)&127)::bigint*72057594037927936::bigint + get_byte(f.sort_bits,1)::bigint*281474976710656::bigint
                 + get_byte(f.sort_bits,2)::bigint*1099511627776::bigint + get_byte(f.sort_bits,3)::bigint*4294967296::bigint
                 + get_byte(f.sort_bits,4)::bigint*16777216::bigint + get_byte(f.sort_bits,5)::bigint*65536::bigint
                 + get_byte(f.sort_bits,6)::bigint*256::bigint + get_byte(f.sort_bits,7)::bigint))::numeric
             WHEN 'created_at' THEN extract(epoch FROM f.created_at)*1000000::numeric
             WHEN 'updated_at' THEN extract(epoch FROM f.updated_at)*1000000::numeric
             WHEN 'start_date' THEN (f.start_date-DATE '1970-01-01')::numeric
             WHEN 'target_date' THEN (f.target_date-DATE '1970-01-01')::numeric
             WHEN 'priority' THEN (CASE f.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END)::numeric
             WHEN 'sub_issues_count' THEN f.child_count::numeric
             WHEN 'link_count' THEN f.link_count::numeric
             WHEN 'attachment_count' THEN f.attachment_count::numeric
           END AS k_num
    FROM filtered f
), expanded AS (
    -- An issue once per (group key, lane key); the ordinals mark its first row
    -- on either side.
    SELECT k.*, (k.k_num IS NULL AND k.k_text IS NULL) AS k_null,
           CASE WHEN sqlc.arg(group_by)::text<>'' THEN coalesce(g.key,'none') END AS group_key,
           CASE WHEN sqlc.arg(sub_group_by)::text<>'' THEN coalesce(l.key,'none') END AS sub_group_key,
           coalesce(g.n,1)=1 AS first_group, coalesce(l.n,1)=1 AS first_lane
    FROM counted k
    LEFT JOIN LATERAL unnest(CASE sqlc.arg(group_by)::text
        WHEN 'label_id' THEN ARRAY(SELECT r.label_id::text FROM issue_labels r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        WHEN 'assignee_id' THEN ARRAY(SELECT r.assignee_id::text FROM issue_assignees r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        WHEN 'cycle_id' THEN ARRAY(SELECT r.cycle_id::text FROM cycle_issues r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        WHEN 'module_id' THEN ARRAY(SELECT r.module_id::text FROM module_issues r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        ELSE ARRAY[k.own_group] END) WITH ORDINALITY AS g(key, n) ON sqlc.arg(group_by)::text<>''
    LEFT JOIN LATERAL unnest(CASE sqlc.arg(sub_group_by)::text
        WHEN 'label_id' THEN ARRAY(SELECT r.label_id::text FROM issue_labels r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        WHEN 'assignee_id' THEN ARRAY(SELECT r.assignee_id::text FROM issue_assignees r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        WHEN 'cycle_id' THEN ARRAY(SELECT r.cycle_id::text FROM cycle_issues r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        WHEN 'module_id' THEN ARRAY(SELECT r.module_id::text FROM module_issues r WHERE r.issue_id=k.id AND r.deleted_at IS NULL)
        ELSE ARRAY[k.own_lane] END) WITH ORDINALITY AS l(key, n) ON sqlc.arg(sub_group_by)::text<>''
    -- A group's page counts the group alone. A cell's needs the other cells, for
    -- the totals of its group and its lane, and is chosen in ranked.
    WHERE sqlc.arg(sub_group_by)::text<>'' OR sqlc.narg(group_key)::text IS NULL OR coalesce(g.key,'none')=sqlc.narg(group_key)::text
), cells AS (
    -- Every total is a window over the one stream that counts an issue once: a
    -- group's on its first lane row, a lane's on its first group row. Joining
    -- separately counted streams would leave the join method to estimates.
    SELECT e.*,
           CASE WHEN sqlc.arg(group_by)::text<>'' THEN count(*) FILTER (WHERE e.first_lane) OVER (PARTITION BY e.group_key) END AS group_total,
           CASE WHEN sqlc.arg(sub_group_by)::text<>'' THEN count(*) FILTER (WHERE e.first_group) OVER (PARTITION BY e.sub_group_key) END AS subgroup_total,
           CASE WHEN sqlc.arg(sub_group_by)::text<>'' THEN count(*) OVER (PARTITION BY e.group_key, e.sub_group_key) END AS cell_total
    FROM expanded e
), ranked AS (
    SELECT k.*, row_number() OVER (
        PARTITION BY CASE WHEN sqlc.arg(group_by)::text<>'' THEN k.group_key END, CASE WHEN sqlc.arg(sub_group_by)::text<>'' THEN k.sub_group_key END
        -- A key is a number or a text; without one, last in both directions.
        ORDER BY CASE WHEN NOT sqlc.arg(descending)::boolean THEN k.k_num END ASC NULLS LAST,
                 CASE WHEN sqlc.arg(descending)::boolean THEN k.k_num END DESC NULLS LAST,
                 CASE WHEN NOT sqlc.arg(descending)::boolean THEN k.k_text END COLLATE "C" ASC NULLS LAST,
                 CASE WHEN sqlc.arg(descending)::boolean THEN k.k_text END COLLATE "C" DESC NULLS LAST,
                 CASE WHEN NOT sqlc.arg(descending)::boolean THEN k.id END ASC,
                 CASE WHEN sqlc.arg(descending)::boolean THEN k.id END DESC) AS page_position
    FROM cells k
    WHERE (sqlc.narg(group_key)::text IS NULL OR k.group_key=sqlc.narg(group_key)::text)
      AND (sqlc.narg(sub_group_key)::text IS NULL OR k.sub_group_key=sqlc.narg(sub_group_key)::text)
      AND (NOT sqlc.arg(has_cursor)::boolean OR
          (k.k_null AND NOT sqlc.arg(cursor_null)::boolean) OR
          (k.k_null=sqlc.arg(cursor_null)::boolean AND
           (CASE WHEN sqlc.arg(descending)::boolean THEN
               (k.k_num<sqlc.narg(cursor_num)::bigint::numeric OR k.k_text COLLATE "C"<sqlc.narg(cursor_text)::text COLLATE "C")
             ELSE (k.k_num>sqlc.narg(cursor_num)::bigint::numeric OR k.k_text COLLATE "C">sqlc.narg(cursor_text)::text COLLATE "C") END
            OR ((k.k_null OR k.k_num=sqlc.narg(cursor_num)::bigint::numeric OR k.k_text COLLATE "C"=sqlc.narg(cursor_text)::text COLLATE "C")
                AND CASE WHEN sqlc.arg(descending)::boolean THEN k.id<sqlc.narg(cursor_id)::uuid ELSE k.id>sqlc.narg(cursor_id)::uuid END))))
), paged AS MATERIALIZED (
    -- Carry the one authoritative order through the page's full projection.
    -- The limit is for the planner alone: one page, of the list or of a group
    -- or cell, has no more rows.
    SELECT r.id, r.own_only, r.total, r.group_key, r.group_total, r.sub_group_key, r.subgroup_total, r.cell_total,
           r.k_num, r.k_text, r.child_count, r.link_count, r.attachment_count, r.page_position
    FROM ranked r WHERE r.page_position <= sqlc.arg(page_size)::integer
    LIMIT CASE WHEN sqlc.arg(group_by)::text='' OR sqlc.narg(group_key)::text IS NOT NULL AND (sqlc.arg(sub_group_by)::text='' OR sqlc.narg(sub_group_key)::text IS NOT NULL)
          THEN sqlc.arg(page_size)::integer END
)
SELECT i.id, i.workspace_id, i.project_id, i.sequence_id, i.name, i.state_id, i.priority,
       i.start_date, i.target_date, i.parent_id, i.sort_order, i.completed_at, i.archived_at,
       i.created_by_id, i.updated_by_id, i.created_at, i.updated_at, k.total::bigint AS total,
       coalesce(k.group_key,'')::text AS group_key, coalesce(k.group_total,0)::bigint AS group_total,
       coalesce(k.sub_group_key,'')::text AS sub_group_key, coalesce(k.subgroup_total,0)::bigint AS subgroup_total, coalesce(k.cell_total,0)::bigint AS cell_total,
       coalesce(k.k_num,0)::bigint AS key_num, coalesce(k.k_text,'')::text AS key_text, (k.k_num IS NULL AND k.k_text IS NULL)::boolean AS key_null,
       coalesce(k.child_count,(SELECT count(*) FROM issues c WHERE c.parent_id=i.id AND c.deleted_at IS NULL AND c.archived_at IS NULL
                              AND (NOT k.own_only OR c.created_by_id=sqlc.arg(actor_id)::uuid)))::bigint AS sub_issues_count,
       coalesce(k.link_count,(SELECT count(*) FROM issue_links l WHERE l.issue_id=i.id AND l.deleted_at IS NULL))::bigint AS link_count,
       coalesce(k.attachment_count,0)::bigint AS attachment_count,
       coalesce((SELECT array_agg(a.assignee_id ORDER BY a.assignee_id) FROM issue_assignees a WHERE a.issue_id=i.id AND a.deleted_at IS NULL),'{}'::uuid[])::uuid[] AS assignee_ids,
       coalesce((SELECT array_agg(l.label_id ORDER BY l.label_id) FROM issue_labels l WHERE l.issue_id=i.id AND l.deleted_at IS NULL),'{}'::uuid[])::uuid[] AS label_ids,
       ci.cycle_id,
       coalesce((SELECT array_agg(m.module_id ORDER BY m.module_id) FROM module_issues m WHERE m.issue_id=i.id AND m.deleted_at IS NULL),'{}'::uuid[])::uuid[] AS module_ids
-- Each row by its id: the planner takes a work item to be in ten groups, and
-- would read the whole table for so many.
FROM paged k CROSS JOIN LATERAL (SELECT * FROM issues r WHERE r.id=k.id LIMIT 1) i
LEFT JOIN cycle_issues ci ON ci.issue_id=i.id AND ci.deleted_at IS NULL
ORDER BY (k.group_key='none'),
         CASE sqlc.arg(group_by)::text
           WHEN 'priority' THEN CASE k.group_key WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END
           WHEN 'state_group' THEN CASE k.group_key WHEN 'backlog' THEN 0 WHEN 'unstarted' THEN 1 WHEN 'started' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END
           ELSE 0 END,
         k.group_key COLLATE "C",
         (k.sub_group_key='none'),
         CASE sqlc.arg(sub_group_by)::text
           WHEN 'priority' THEN CASE k.sub_group_key WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END
           WHEN 'state_group' THEN CASE k.sub_group_key WHEN 'backlog' THEN 0 WHEN 'unstarted' THEN 1 WHEN 'started' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END
           ELSE 0 END,
         k.sub_group_key COLLATE "C",
         k.page_position;
