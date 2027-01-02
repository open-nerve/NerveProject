-- name: InsertMCPCalls :exec
-- JSON is an internal envelope for a bounded batch, including one array
-- per row of visible UUIDs. The table contains only typed columns.
INSERT INTO mcp_calls (
    request_id, actor_id, client_digest, workspace_id, connection_id, grant_id, grant_version, protocol_version,
    method, tool, branch, resource_ids, required_right, outcome, error_code, steps, status, duration_ms, created_at, replayed
)
SELECT request_id, actor_id, client_digest, workspace_id, connection_id, grant_id, grant_version, protocol_version,
       method, tool, branch, resource_ids, required_right, outcome, error_code, steps, status, duration_ms, created_at, replayed
FROM jsonb_to_recordset(sqlc.arg(batch_data)::jsonb) AS entry (
    request_id uuid, actor_id uuid, client_digest text, workspace_id uuid, connection_id uuid, grant_id uuid, grant_version bigint, protocol_version text,
    method text, tool text, branch text, resource_ids uuid[], required_right text, outcome text, error_code text, steps integer,
    status integer, duration_ms integer, created_at timestamptz, replayed boolean
)
ON CONFLICT (request_id) DO NOTHING;

-- name: ExpireMCPCalls :execrows
WITH doomed AS MATERIALIZED (
    SELECT d.request_id FROM mcp_calls AS d
    WHERE d.created_at < sqlc.arg(before_time)::timestamptz
    ORDER BY d.created_at, d.request_id
    LIMIT sqlc.arg(batch)
    FOR UPDATE SKIP LOCKED
)
DELETE FROM mcp_calls AS l
USING doomed
WHERE l.request_id = doomed.request_id;
