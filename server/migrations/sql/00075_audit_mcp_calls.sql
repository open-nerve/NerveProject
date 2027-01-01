-- +goose Up
-- Loss-tolerant statistics; approval and write receipts have their own
-- transaction. No RPC ID, request bodies, text, token, URI or foreign key.
CREATE TABLE mcp_calls (
    request_id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    client_digest text NOT NULL,
    workspace_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    grant_id uuid NOT NULL,
    grant_version bigint NOT NULL,
    protocol_version text NOT NULL,
    method text NOT NULL,
    tool text NOT NULL,
    branch text NOT NULL,
    resource_ids uuid[] NOT NULL,
    required_right text NOT NULL,
    outcome text NOT NULL,
    error_code text NOT NULL,
    steps integer NOT NULL,
    status integer NOT NULL,
    duration_ms integer NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT mcp_calls_classification CHECK (
        client_digest ~ '^[0-9a-f]{64}$'
        AND protocol_version IN ('', '2026-07-28', '2025-11-25')
        AND method IN ('', 'initialize', 'notifications/initialized', 'notifications/cancelled', 'ping', 'server/discover', 'tools/list', 'tools/call')
        AND outcome IN ('ok','protocol_error','tool_error','denied','timeout','rate_limited','cancelled','internal_error')
        AND tool ~ '^[a-z0-9_]{0,64}$' AND branch ~ '^[a-zA-Z0-9_.-]{0,64}$'
        AND required_right ~ '^[a-zA-Z0-9_.-]{0,64}$' AND error_code ~ '^[a-zA-Z0-9_.-]{0,64}$'
    ),
    CONSTRAINT mcp_calls_bounds CHECK (
        grant_version > 0 AND cardinality(resource_ids) <= 25 AND steps >= 0 AND duration_ms >= 0 AND status BETWEEN 100 AND 599
    )
);
CREATE INDEX mcp_calls_actor_idx ON mcp_calls(actor_id,created_at DESC,request_id DESC);
CREATE INDEX mcp_calls_connection_idx ON mcp_calls(actor_id,connection_id,created_at DESC,request_id DESC);
CREATE INDEX mcp_calls_expiry_idx ON mcp_calls(created_at,request_id);

-- +goose Down
DROP TABLE mcp_calls;
