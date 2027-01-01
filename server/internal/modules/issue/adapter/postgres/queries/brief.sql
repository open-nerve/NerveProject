-- name: IssueBrief :many
-- Directories come from the same scoped membership and ListStates reads
-- as ListIssues. Do not restrict blocker dates or the blocker project to
-- the output bin. Both endpoints must be open and readable.
WITH scope AS (
  SELECT * FROM ROWS FROM(unnest(sqlc.arg(project_ids)::uuid[]),
    unnest(sqlc.arg(project_own)::boolean[]),unnest(sqlc.arg(local_days)::text[])) AS p(id,own_only,today)
), readable AS MATERIALIZED (
  SELECT i.id, i.project_id, i.sequence_id, i.target_date, p.today::date AS day_here
  FROM issues i JOIN scope p ON p.id=i.project_id
  WHERE i.deleted_at IS NULL AND i.archived_at IS NULL AND i.state_id=ANY(sqlc.arg(open_states)::uuid[])
    AND (NOT p.own_only OR i.created_by_id=sqlc.arg(actor_id)::uuid)
), ranked AS (
  SELECT a.*, row_number() OVER (PARTITION BY a.project_id ORDER BY a.target_date NULLS LAST,a.sequence_id) AS rn
  FROM readable a
  WHERE (sqlc.narg(project)::uuid IS NULL OR a.project_id=sqlc.narg(project))
    AND (sqlc.narg(first_day)::date IS NULL OR a.target_date>=sqlc.narg(first_day))
    AND (sqlc.narg(last_day)::date IS NULL OR a.target_date<=sqlc.narg(last_day))
    AND CASE sqlc.arg(focus)::text
      WHEN 'mine' THEN EXISTS(SELECT 1 FROM issue_assignees ia WHERE ia.issue_id=a.id AND ia.deleted_at IS NULL AND ia.assignee_id=sqlc.arg(actor_id))
      WHEN 'overdue' THEN a.target_date<a.day_here
      WHEN 'blocked' THEN EXISTS(SELECT 1 FROM issue_relations r JOIN readable b ON b.id=r.related_issue_id
        WHERE r.issue_id=a.id AND r.deleted_at IS NULL AND r.relation_type='blocked_by')
      ELSE false END
)
SELECT project_id, count(*) AS total,
  count(*) FILTER (WHERE target_date<day_here) AS overdue,
  count(*) FILTER (WHERE target_date=day_here) AS due_today,
  count(*) FILTER (WHERE target_date>day_here) AS later,
  count(*) FILTER (WHERE target_date IS NULL) AS no_due,
  (array_agg(sequence_id ORDER BY rn) FILTER (WHERE rn<=3))::int[] AS evidence
FROM ranked GROUP BY project_id;
