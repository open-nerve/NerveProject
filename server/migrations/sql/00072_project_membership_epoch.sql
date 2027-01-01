-- +goose Up
ALTER TABLE project_members ADD COLUMN membership_epoch bigint NOT NULL DEFAULT 1 CHECK (membership_epoch > 0);

-- +goose Down
ALTER TABLE project_members DROP COLUMN membership_epoch;
