-- An invitation is deleted as it is accepted, at the moment of the answer, so no one reads an accepted one back, and an
-- accepted row is told by its two times being one moment. The column said nothing more; its check goes with it.

-- +goose Up
ALTER TABLE workspace_member_invites DROP COLUMN accepted;

-- +goose Down
ALTER TABLE workspace_member_invites ADD COLUMN accepted boolean NOT NULL DEFAULT false;
UPDATE workspace_member_invites SET accepted = true WHERE deleted_at = responded_at;
ALTER TABLE workspace_member_invites
    ADD CONSTRAINT workspace_member_invites_responded_check CHECK (responded_at IS NOT NULL OR NOT accepted);
