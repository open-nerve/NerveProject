-- name: InsertCalls :exec
-- A batch of the call log in one statement (M8 P3a spec §2.4, R5): each array has one element per call. A session's
-- call has no token: the zero id here, NULL in the row; a call without an address the empty text, NULL too (the arrays
-- hold no NULL). A call whose id is there already is passed over, so a retry of a batch whose first try did commit is
-- no error and adds nothing (re-109 m5).
INSERT INTO api_activity_logs (id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms, ip, user_agent,
                               request_id, created_at)
SELECT c.id, c.actor_id, c.credential_kind, nullif(c.api_token_id, '00000000-0000-0000-0000-000000000000'::uuid), c.method, c.route,
       c.path, c.status, c.duration_ms, nullif(c.ip, '')::inet, c.user_agent, c.request_id, c.created_at
FROM ROWS FROM (unnest(sqlc.arg(ids)::uuid[]), unnest(sqlc.arg(actor_ids)::uuid[]), unnest(sqlc.arg(credential_kinds)::text[]),
                unnest(sqlc.arg(api_token_ids)::uuid[]), unnest(sqlc.arg(methods)::text[]), unnest(sqlc.arg(routes)::text[]),
                unnest(sqlc.arg(paths)::text[]), unnest(sqlc.arg(statuses)::integer[]), unnest(sqlc.arg(durations)::integer[]),
                unnest(sqlc.arg(ips)::text[]), unnest(sqlc.arg(user_agents)::text[]), unnest(sqlc.arg(request_ids)::text[]),
                unnest(sqlc.arg(created_ats)::timestamptz[]))
    AS c(id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms, ip, user_agent, request_id, created_at)
ON CONFLICT (id) DO NOTHING;

-- name: ListCalls :many
-- One page of the actor's calls, newest first and then by id (M8 P3a spec §2.4, R12): from the start, or after the
-- cursor's row. Another account's never come. The row comparison casts both parameters, or sqlc types the id as a time
-- (M2 design 3.14). api_activity_logs_actor_id_created_at_idx reads the page in its order; so may the created_at index
-- read backwards (R7).
SELECT id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms, ip, user_agent, request_id, created_at
FROM api_activity_logs
WHERE actor_id = sqlc.arg(actor_id)
  AND (sqlc.narg(cursor_created_at)::timestamptz IS NULL
       OR (created_at, id) < (sqlc.narg(cursor_created_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(row_limit);

-- name: ListTokenCalls :many
-- One page of the actor's calls by the token, in ListCalls's order (M8 P3a spec §2.4, R7): a statement of its own,
-- whose api_token_id = $2, a strict operator, implies the partial index's predicate api_token_id IS NOT NULL under
-- any plan. One statement with a "no token filters nothing" OR would use that index under a custom plan only, which
-- the pool's plan_cache_mode forces; this one does not depend on the setting (re-110 o1). Another account's token
-- answers none.
SELECT id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms, ip, user_agent, request_id, created_at
FROM api_activity_logs
WHERE actor_id = sqlc.arg(actor_id) AND api_token_id = sqlc.arg(api_token_id)::uuid
  AND (sqlc.narg(cursor_created_at)::timestamptz IS NULL
       OR (created_at, id) < (sqlc.narg(cursor_created_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(row_limit);

-- name: ExpireLogs :execrows
-- At most batch of the calls created before the bound, the oldest first, deleted for good (M8 design 4.3, M8 P3a spec
-- §2.4): cleanup.expire_logs's batch. A row another transaction holds is passed over, not waited for, and goes in a
-- later batch. The locked rows are a MATERIALIZED CTE, read once: an IN subquery the plan rescans locks again on each
-- scan, passing over the rows this statement deleted, so it deletes past its batch (M7-M8-05).
WITH doomed AS MATERIALIZED (
    SELECT d.id FROM api_activity_logs AS d
    WHERE d.created_at < sqlc.arg(before)::timestamptz
    ORDER BY d.created_at
    LIMIT sqlc.arg(batch)
    FOR UPDATE SKIP LOCKED
)
DELETE FROM api_activity_logs AS l
USING doomed
WHERE l.id = doomed.id;
