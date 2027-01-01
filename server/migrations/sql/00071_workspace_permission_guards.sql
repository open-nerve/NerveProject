-- Consent names an active generation. Rejoining the same member row never
-- revives a prior generation. Guard rows outlive an individual membership.
-- +goose Up
ALTER TABLE workspace_members ADD COLUMN membership_epoch bigint NOT NULL DEFAULT 1 CHECK (membership_epoch > 0);

CREATE TABLE workspace_permission_guards (
    workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX workspace_permission_guards_user_id_idx ON workspace_permission_guards (user_id);

-- +goose Down
DROP TABLE workspace_permission_guards;
ALTER TABLE workspace_members DROP COLUMN membership_epoch;
