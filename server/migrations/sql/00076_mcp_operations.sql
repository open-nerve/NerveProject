-- +goose Up
-- The first unique insert serializes competing processes before planning
-- becomes executable. After the receipt window only this digest survives.
CREATE TABLE mcp_operation_keys (
    fingerprint text PRIMARY KEY CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
    reject_until timestamptz
);
CREATE INDEX mcp_operation_keys_expiry_idx ON mcp_operation_keys(reject_until) WHERE reject_until IS NOT NULL;

CREATE TABLE mcp_operations (
    id uuid PRIMARY KEY,
    fingerprint text NOT NULL UNIQUE REFERENCES mcp_operation_keys(fingerprint),
    user_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    client_id text NOT NULL,
    grant_id uuid NOT NULL,
    grant_version bigint NOT NULL,
    issuer text NOT NULL,
    resource text NOT NULL,
    tool text NOT NULL,
    key_digest text NOT NULL,
    args_digest text NOT NULL,
    plan_digest text NOT NULL,
    summary text NOT NULL,
    plan bytea,
    step_count integer NOT NULL,
    status text NOT NULL,
    failure_code text NOT NULL DEFAULT '',
    approval_required boolean NOT NULL,
    high_risk boolean NOT NULL,
    external boolean NOT NULL,
    approved_user_id uuid,
    approved_session_id uuid,
    browser_key text,
    browser_epoch bigint,
    approved_at timestamptz,
    approval_expires_at timestamptz,
    lease_epoch bigint NOT NULL DEFAULT 0,
    lease_until timestamptz,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    retain_until timestamptz NOT NULL,
    CONSTRAINT mcp_operations_identity CHECK (
        grant_version > 0 AND client_id <> '' AND issuer <> '' AND resource <> ''
        AND key_digest ~ '^[0-9a-f]{64}$' AND args_digest ~ '^[0-9a-f]{64}$' AND plan_digest ~ '^[0-9a-f]{64}$'
        AND tool ~ '^[a-z0-9_]{1,64}$' AND failure_code ~ '^[a-zA-Z0-9_.-]{0,64}$'
    ),
    CONSTRAINT mcp_operations_status CHECK (
        status IN ('prepared','approval_required','pending','ok','unchanged','partial','failed','unknown')
        AND step_count BETWEEN 1 AND 20 AND lease_epoch >= 0
        AND (status='pending') = (lease_until IS NOT NULL)
        AND (status<>'pending' OR lease_epoch > 0)
        AND (status NOT IN ('prepared','approval_required','pending') OR plan IS NOT NULL)
        AND (NOT high_risk OR approval_required)
        AND (status <> 'approval_required' OR approval_required)
        AND expires_at <= created_at + interval '10 minutes'
    ),
    CONSTRAINT mcp_operations_approval CHECK (
        ((approved_user_id IS NULL AND approved_session_id IS NULL AND browser_key IS NULL AND browser_epoch IS NULL
          AND approved_at IS NULL AND approval_expires_at IS NULL)
         OR (approval_required AND approved_user_id IS NOT NULL AND approved_user_id=user_id AND approved_session_id IS NOT NULL
             AND browser_key IS NOT NULL AND browser_key ~ '^[0-9a-f]{64}$' AND browser_epoch IS NOT NULL AND browser_epoch>0
             AND (approved_at IS NULL AND approval_expires_at IS NULL OR approved_at IS NOT NULL AND approval_expires_at IS NOT NULL
                  AND approved_at < approval_expires_at AND approval_expires_at <= expires_at
                  AND (NOT high_risk OR approval_expires_at <= approved_at + interval '5 minutes'))))
        AND (NOT approval_required OR status NOT IN ('prepared','pending') OR approved_at IS NOT NULL)
    )
);
CREATE INDEX mcp_operations_owner_idx ON mcp_operations(user_id,created_at DESC,id DESC);
CREATE INDEX mcp_operations_connection_idx ON mcp_operations(user_id,connection_id,created_at DESC,id DESC);
CREATE INDEX mcp_operations_pending_idx ON mcp_operations(user_id,created_at DESC,id DESC) WHERE status='approval_required';
CREATE INDEX mcp_operations_recover_idx ON mcp_operations(lease_until,id) WHERE status='pending';
CREATE INDEX mcp_operations_expiry_idx ON mcp_operations(retain_until,id);
CREATE INDEX mcp_operations_plan_idx ON mcp_operations(expires_at,id) WHERE plan IS NOT NULL;

-- A placeholder is inserted for every frozen step. Its exclusive row lock
-- protects the absence of a receipt too. Only committed_at proves an effect.
CREATE TABLE mcp_operation_steps (
    operation_id uuid NOT NULL REFERENCES mcp_operations(id) ON DELETE CASCADE,
    step integer NOT NULL,
    lease_epoch bigint,
    status text,
    code text NOT NULL DEFAULT '',
    revision text NOT NULL DEFAULT '',
    resource_ids uuid[] NOT NULL DEFAULT '{}',
    target_ids uuid[] NOT NULL DEFAULT '{}',
    unchanged_ids uuid[] NOT NULL DEFAULT '{}',
    relation_targets uuid[] NOT NULL DEFAULT '{}',
    relation_ids uuid[] NOT NULL DEFAULT '{}',
    sequence_no integer NOT NULL DEFAULT 0,
    fields text[] NOT NULL DEFAULT '{}',
    events integer NOT NULL DEFAULT 0,
    subscriptions integer NOT NULL DEFAULT 0,
    bindings integer NOT NULL DEFAULT 0,
    versions integer NOT NULL DEFAULT 0,
    affected integer NOT NULL DEFAULT 0,
    committed_at timestamptz,
    PRIMARY KEY (operation_id,step),
    CONSTRAINT mcp_operation_steps_receipt CHECK (
        step BETWEEN 0 AND 19 AND code ~ '^[a-zA-Z0-9_.-]{0,64}$' AND length(revision)<=256
        AND least(sequence_no,events,subscriptions,bindings,versions,affected)>=0
        AND cardinality(target_ids) + cardinality(unchanged_ids) <= 20
        AND cardinality(relation_targets) = cardinality(relation_ids)
        AND cardinality(relation_targets) <= cardinality(target_ids)
        AND relation_targets <@ target_ids AND NOT target_ids && unchanged_ids
        AND ((committed_at IS NULL AND status IS NULL AND lease_epoch IS NULL AND code='' AND revision='' AND cardinality(resource_ids)=0
              AND cardinality(target_ids)=0 AND cardinality(unchanged_ids)=0)
             OR (committed_at IS NOT NULL AND status IS NOT NULL AND status IN ('ok','unchanged') AND lease_epoch IS NOT NULL AND lease_epoch>0))
    )
);

-- +goose Down
DROP TABLE mcp_operation_steps;
DROP TABLE mcp_operations;
DROP TABLE mcp_operation_keys;
