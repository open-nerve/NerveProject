-- +goose Up
-- Only digests of random browser locators, proof handles and credentials
-- persist. Session IDs and workspace IDs are bindings, never bearer tokens.
CREATE TABLE oauth_browsers (
    locator bytea PRIMARY KEY CHECK (octet_length(locator) = 32),
    generation bigint NOT NULL CHECK (generation > 0),
    user_id uuid, session_id uuid,
    touched_at timestamptz NOT NULL,
    CHECK ((user_id IS NULL) = (session_id IS NULL))
);
CREATE INDEX oauth_browsers_touched_idx ON oauth_browsers(touched_at);
CREATE INDEX oauth_browsers_user_idx ON oauth_browsers(user_id);

CREATE TABLE oauth_interactions (
    handle_hash bytea PRIMARY KEY CHECK (octet_length(handle_hash) = 32),
    browser bytea NOT NULL REFERENCES oauth_browsers(locator) ON DELETE CASCADE,
    generation bigint NOT NULL CHECK (generation > 0),
    user_id uuid, session_id uuid, csrf_hash bytea,
    request jsonb NOT NULL CHECK (jsonb_typeof(request) = 'object'),
    expires_at timestamptz NOT NULL, decided_at timestamptz,
    CHECK ((user_id IS NULL) = (session_id IS NULL)),
    CHECK (csrf_hash IS NULL OR octet_length(csrf_hash) = 32)
);
CREATE INDEX oauth_interactions_expiry_idx ON oauth_interactions(expires_at);
CREATE INDEX oauth_interactions_browser_idx ON oauth_interactions(browser);
CREATE INDEX oauth_interactions_user_idx ON oauth_interactions(user_id);
-- Client digests also cover the client id. Keep unbounded remote URLs
-- out of btree tuples when a rollout withdraws a registration.
CREATE INDEX oauth_interactions_client_idx ON oauth_interactions((request->>'ClientDigest')) WHERE decided_at IS NULL;

CREATE TABLE oauth_proofs (
    proof_hash bytea PRIMARY KEY CHECK(octet_length(proof_hash) = 32),
    browser bytea NOT NULL REFERENCES oauth_browsers(locator) ON DELETE CASCADE,
    generation bigint NOT NULL CHECK (generation > 0),
    user_id uuid NOT NULL, session_id uuid NOT NULL,
    intent bytea NOT NULL CHECK(octet_length(intent) = 32),
    expires_at timestamptz NOT NULL
);
CREATE INDEX oauth_proofs_expiry_idx ON oauth_proofs(expires_at);
CREATE INDEX oauth_proofs_browser_idx ON oauth_proofs(browser);
CREATE INDEX oauth_proofs_user_idx ON oauth_proofs(user_id);

-- Each replacement has a fresh grant id. A connection has at most one
-- unrevoked version. Resource/issuer and the original consent never change.
CREATE TABLE oauth_grants (
    id uuid PRIMARY KEY,
    connection_id uuid NOT NULL, version bigint NOT NULL CHECK(version > 0),
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    client_id text NOT NULL, client_digest text NOT NULL,
    issuer text NOT NULL, resource text NOT NULL, redirect_uri text NOT NULL,
    workspace_id uuid NOT NULL, membership_epoch bigint NOT NULL CHECK(membership_epoch > 0),
    selection jsonb NOT NULL CHECK (jsonb_typeof(selection) = 'object'),
    created_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
    revoked_at timestamptz, last_used_at timestamptz,
    CHECK(expires_at > created_at),
    UNIQUE(connection_id,version)
);
CREATE UNIQUE INDEX oauth_grants_current_idx ON oauth_grants(connection_id) WHERE revoked_at IS NULL;
CREATE INDEX oauth_grants_user_idx ON oauth_grants(user_id,client_id,created_at);
CREATE INDEX oauth_grants_client_idx ON oauth_grants(client_digest) WHERE revoked_at IS NULL;
CREATE INDEX oauth_grants_expiry_idx ON oauth_grants(expires_at);

-- Persist the first observed ceiling once. Rejoining cannot overwrite it.
CREATE TABLE oauth_project_limits (
    grant_id uuid NOT NULL REFERENCES oauth_grants ON DELETE CASCADE,
    project_id uuid NOT NULL, membership_epoch bigint NOT NULL CHECK(membership_epoch > 0),
    own_only boolean NOT NULL, rights text[] NOT NULL,
    PRIMARY KEY(grant_id, project_id)
);

-- A code and its descendants share a family. Spent hashes remain through
-- grant expiry to detect reuse. Never extend the family's absolute expiry.
CREATE TABLE oauth_credentials (
    digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
    grant_id uuid NOT NULL REFERENCES oauth_grants ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('code','access','refresh')),
    family_id uuid NOT NULL, scope text NOT NULL,
    challenge text NOT NULL, session_id uuid NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    CHECK ((kind = 'code' AND length(challenge) = 43) OR (kind <> 'code' AND challenge = ''))
);
CREATE INDEX oauth_credentials_grant_idx ON oauth_credentials(grant_id);
CREATE INDEX oauth_credentials_expiry_idx ON oauth_credentials(expires_at);
CREATE INDEX oauth_credentials_family_idx ON oauth_credentials(family_id);
CREATE UNIQUE INDEX oauth_credentials_live_idx ON oauth_credentials(family_id,kind) WHERE consumed_at IS NULL AND kind IN ('code','refresh');

-- +goose Down
DROP TABLE oauth_credentials;
DROP TABLE oauth_project_limits;
DROP TABLE oauth_grants;
DROP TABLE oauth_proofs;
DROP TABLE oauth_interactions;
DROP TABLE oauth_browsers;
