-- +goose Up
-- A bootstrap grant outlives both approval and operation-key retention.
-- The grant, not a token or a retry key, pays for the one creation.
CREATE TABLE oauth_workspace_creations (
    grant_id uuid PRIMARY KEY REFERENCES oauth_grants(id) ON DELETE CASCADE,
    operation_id uuid NOT NULL UNIQUE
);

-- +goose Down
DROP TABLE oauth_workspace_creations;
