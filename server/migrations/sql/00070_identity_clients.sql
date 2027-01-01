-- Dynamic public clients only. Pre-registrations belong to the deployment,
-- and URL client identifiers are checked against their live metadata.
-- +goose Up
CREATE TABLE oauth_clients (
    id text PRIMARY KEY CHECK (id LIKE 'dcr-%' AND length(id) BETWEEN 24 AND 96),
    slot integer UNIQUE NOT NULL CHECK (slot BETWEEN 1 AND 256),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    redirect_uris text[] NOT NULL CHECK (cardinality(redirect_uris) BETWEEN 1 AND 8),
    scopes text[] NOT NULL CHECK (cardinality(scopes) BETWEEN 1 AND 3 AND
        scopes <@ ARRAY['nerve.read','nerve.collaborate','nerve.delegate']::text[]),
    created_at timestamptz NOT NULL,
    disabled_at timestamptz
);

-- +goose Down
DROP TABLE oauth_clients;
