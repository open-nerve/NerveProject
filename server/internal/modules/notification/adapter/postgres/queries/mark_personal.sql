-- name: LockPersonalInboxBatch :many
-- Same predicates as MarkNotificationsRead. Keep the row locks across
-- the authorization check, then update exactly this selection.
SELECT r.id FROM notifications r
WHERE r.receiver_id = sqlc.arg(actor_id)::uuid AND r.workspace_id = sqlc.arg(workspace_id) AND r.deleted_at IS NULL AND r.read_at IS NULL
  AND r.created_at <= sqlc.arg(now)::timestamptz
  AND EXISTS (SELECT 1 FROM ROWS FROM (unnest(sqlc.arg(project_ids)::uuid[]), unnest(sqlc.arg(project_own)::boolean[])) AS g(project_id, own_only)
              WHERE g.project_id = r.project_id AND (NOT g.own_only OR r.issue_created_by_id = sqlc.arg(actor_id)::uuid))
  AND r.sender = ANY(sqlc.arg(senders)::text[])
  AND (r.archived_at IS NOT NULL) = sqlc.arg(archived)::boolean
  AND (sqlc.arg(archived)::boolean OR (sqlc.arg(snoozed)::boolean AND r.snoozed_till > sqlc.arg(now)::timestamptz)
       OR (NOT sqlc.arg(snoozed)::boolean AND (r.snoozed_till IS NULL OR r.snoozed_till <= sqlc.arg(now)::timestamptz)))
  AND r.id > sqlc.arg(after)::uuid
ORDER BY r.id LIMIT sqlc.arg(batch) FOR NO KEY UPDATE SKIP LOCKED;

-- name: ApplyPersonalInboxBatch :execrows
UPDATE notifications SET read_at=sqlc.arg(now)::timestamptz,
  updated_at=sqlc.arg(now), updated_by_id=sqlc.arg(actor_id)::uuid
WHERE id=ANY(sqlc.arg(ids)::uuid[]) AND receiver_id=sqlc.arg(actor_id)
  AND workspace_id=sqlc.arg(workspace_id)::uuid AND deleted_at IS NULL AND read_at IS NULL;

-- name: SavePersonalInboxBatch :exec
INSERT INTO notification_mark_batches(operation_id,receiver_id,tab,requested_kind,archived,snoozed,ordinal,cutoff,scope_digest,marked,last_id,terminal,expires_at)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13);

-- name: PersonalInboxEvidence :many
SELECT operation_id,tab,requested_kind,archived,snoozed,scope_digest, count(*)::integer AS batches, sum(marked)::integer AS marked,
       bool_or(terminal) AS finished
FROM notification_mark_batches
WHERE operation_id=ANY(sqlc.arg(operations)::uuid[]) AND receiver_id=sqlc.arg(actor_id)::uuid
  AND expires_at>sqlc.arg(now)::timestamptz
GROUP BY operation_id,tab,requested_kind,archived,snoozed,scope_digest ORDER BY operation_id,tab;

-- name: CountPersonalInboxRemaining :one
SELECT count(*)::integer FROM notifications r
WHERE r.receiver_id = sqlc.arg(actor_id)::uuid AND r.workspace_id = sqlc.arg(workspace_id) AND r.deleted_at IS NULL AND r.read_at IS NULL
  AND EXISTS (SELECT 1 FROM ROWS FROM (unnest(sqlc.arg(project_ids)::uuid[]), unnest(sqlc.arg(project_own)::boolean[])) AS g(project_id, own_only)
              WHERE g.project_id = r.project_id AND (NOT g.own_only OR r.issue_created_by_id = sqlc.arg(actor_id)::uuid))
  AND r.sender = ANY(sqlc.arg(senders)::text[])
  AND (r.archived_at IS NOT NULL) = sqlc.arg(archived)::boolean
  AND (sqlc.arg(archived)::boolean OR (sqlc.arg(snoozed)::boolean AND r.snoozed_till > sqlc.arg(now)::timestamptz)
       OR (NOT sqlc.arg(snoozed)::boolean AND (r.snoozed_till IS NULL OR r.snoozed_till <= sqlc.arg(now)::timestamptz)));

-- name: ExpirePersonalInboxEvidence :execrows
DELETE FROM notification_mark_batches
WHERE (operation_id,tab,ordinal) IN (
 SELECT operation_id,tab,ordinal FROM notification_mark_batches
 WHERE expires_at<=sqlc.arg(now)::timestamptz ORDER BY expires_at
 LIMIT 1000
);
