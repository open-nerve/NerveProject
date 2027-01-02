-- name: RecordOperationEvent :exec
INSERT INTO mcp_operation_events(id,actor_id,connection_id,operation_id,request_id,tool,action,kind,event,step,affected,plan_digest,created_at,grant_id,grant_version,claim_accepted)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16);

-- name: HasConnectionHistory :one
SELECT EXISTS (SELECT 1 FROM delegation_events d WHERE d.actor_id=$1 AND d.connection_id=$2 AND d.created_at>=$3)
    OR EXISTS (SELECT 1 FROM mcp_calls c WHERE c.actor_id=$1 AND c.connection_id=$2 AND c.created_at>=$3)
    OR EXISTS (SELECT 1 FROM mcp_operation_events e WHERE e.actor_id=$1 AND e.connection_id=$2 AND e.created_at>=$3);

-- name: ListHistory :many
-- Apply every filter to the unified stream before the page limit. The
-- actor comes only from the authenticated session, never from the cursor.
WITH history AS (
 SELECT d.id,d.actor_id,d.connection_id,d.request_id,NULL::uuid AS operation_id,
        'delegation'::text AS kind,d.event,''::text AS tool,''::text AS action,0::integer AS step,0::integer AS affected,d.created_at
 FROM delegation_events d
 UNION ALL
 SELECT c.request_id,c.actor_id,c.connection_id,c.request_id,NULL::uuid,
        'call',CASE WHEN c.replayed AND c.outcome='ok' THEN 'replayed' ELSE c.outcome END,c.tool,c.branch,0,0,c.created_at
 FROM mcp_calls c WHERE c.method='tools/call'
 UNION ALL
 SELECT e.id,e.actor_id,e.connection_id,e.request_id,e.operation_id,e.kind,CASE WHEN e.claim_accepted THEN 'claim_accepted' ELSE e.event END,e.tool,e.action,e.step,e.affected,e.created_at
 FROM mcp_operation_events e
)
SELECT id,connection_id,coalesce(request_id,'00000000-0000-0000-0000-000000000000'::uuid)::uuid AS request_id,
       coalesce(operation_id,'00000000-0000-0000-0000-000000000000'::uuid)::uuid AS operation_id,
       kind,event,tool,action,step,affected,created_at
FROM history
WHERE actor_id=sqlc.arg(actor_id)::uuid
  AND (sqlc.narg(connection)::uuid IS NULL OR connection_id=sqlc.narg(connection)::uuid)
  AND (sqlc.narg(request)::uuid IS NULL OR request_id=sqlc.narg(request)::uuid)
  AND created_at>=sqlc.arg(since_time)::timestamptz
  AND (sqlc.narg(until_time)::timestamptz IS NULL OR created_at<sqlc.narg(until_time)::timestamptz)
  AND (sqlc.narg(cursor_time)::timestamptz IS NULL OR
       (created_at,id)<(sqlc.narg(cursor_time)::timestamptz,sqlc.narg(cursor_id)::uuid))
ORDER BY created_at DESC,id DESC LIMIT sqlc.arg(row_limit);

-- name: ExpireOperationEvents :execrows
WITH doomed AS MATERIALIZED (
 SELECT e.id FROM mcp_operation_events e WHERE e.created_at<sqlc.arg(before_time)::timestamptz
 ORDER BY e.created_at,e.id LIMIT sqlc.arg(batch) FOR UPDATE SKIP LOCKED
)
DELETE FROM mcp_operation_events AS e USING doomed WHERE e.id=doomed.id;
