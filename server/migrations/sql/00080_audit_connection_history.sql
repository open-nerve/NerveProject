-- +goose Up
-- No FK to the shorter-lived credentials, operations or business objects.
-- Keep only reconciliation facts. No copy of the plan, private summary,
-- browser locator, resource labels, input values or user-provided keys.
ALTER TABLE delegation_events ADD COLUMN request_id uuid;
ALTER TABLE mcp_calls ADD COLUMN replayed boolean NOT NULL DEFAULT false;
CREATE INDEX delegation_events_connection_idx ON delegation_events(actor_id,connection_id,created_at DESC,id DESC);
CREATE INDEX delegation_events_request_idx ON delegation_events(actor_id,request_id) WHERE request_id IS NOT NULL;
CREATE TABLE mcp_operation_events (
    id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    operation_id uuid NOT NULL,
    grant_id uuid NOT NULL,
    grant_version bigint NOT NULL,
    -- The server accepted an approved claim. It cannot know if the
    -- browser received its response or a recipient opened a link.
    claim_accepted boolean NOT NULL,
    request_id uuid,
    tool text NOT NULL,
    action text NOT NULL,
    kind text NOT NULL,
    event text NOT NULL,
    step integer NOT NULL,
    affected integer NOT NULL,
    plan_digest text NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT mcp_operation_events_classification CHECK (
        tool ~ '^[a-z0-9_]{1,64}$' AND action ~ '^[a-zA-Z0-9_.-]{0,64}$'
        AND plan_digest ~ '^[0-9a-f]{64}$' AND affected>=0 AND grant_version>0
        AND claim_accepted=(tool='manage_invitations' AND kind='step' AND action='M.invite' AND event='ok')
        AND ((kind='approval' AND event IN ('approved','refused') AND step=0 AND affected=0)
          OR (kind='step' AND event IN ('ok','unchanged') AND step BETWEEN 1 AND 20)
          OR (kind='settlement' AND event IN ('ok','unchanged','partial','failed','unknown','prepared') AND step=0 AND affected=0))
    )
);
CREATE UNIQUE INDEX mcp_operation_events_step_idx ON mcp_operation_events(operation_id,step) WHERE kind='step';
CREATE INDEX mcp_operation_events_actor_idx ON mcp_operation_events(actor_id,created_at DESC,id DESC);
CREATE INDEX mcp_operation_events_connection_idx ON mcp_operation_events(actor_id,connection_id,created_at DESC,id DESC);
CREATE INDEX mcp_operation_events_request_idx ON mcp_operation_events(actor_id,request_id) WHERE request_id IS NOT NULL;
CREATE INDEX mcp_operation_events_expiry_idx ON mcp_operation_events(created_at,id);

-- +goose Down
DROP TABLE mcp_operation_events;
DROP INDEX delegation_events_request_idx;
DROP INDEX delegation_events_connection_idx;
ALTER TABLE mcp_calls DROP COLUMN replayed;
ALTER TABLE delegation_events DROP COLUMN request_id;
