-- +goose Up
-- One short-lived encrypted intent for the whole set of choices. No client
-- input, names, request key, credentials or subject IDs in clear text.
CREATE TABLE mcp_choices (
    id uuid PRIMARY KEY,
    ciphertext bytea NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    CONSTRAINT mcp_choices_size CHECK (octet_length(ciphertext) BETWEEN 1 AND 2097152),
    CONSTRAINT mcp_choices_expiry CHECK (expires_at > created_at AND expires_at <= created_at + interval '5 minutes')
);
CREATE INDEX mcp_choices_expiry_idx ON mcp_choices (expires_at, id);

-- +goose Down
DROP TABLE mcp_choices;
