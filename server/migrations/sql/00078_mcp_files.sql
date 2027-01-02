-- +goose Up
-- Fixed target per external step. Never persist the signed request, storage
-- address, filename, or file content in the delegation ledger.
CREATE TABLE mcp_file_reservations (
    operation_id uuid PRIMARY KEY REFERENCES mcp_operations(id) ON DELETE CASCADE,
    target_id uuid NOT NULL UNIQUE,
    candidate_id uuid NOT NULL,
    lease_until timestamptz NOT NULL
);

-- +goose Down
DROP TABLE mcp_file_reservations;
