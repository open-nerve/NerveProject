-- Nothing reads the files by when they were made: the cleanup, which deletes the prepared ones that a week passed over,
-- goes through all of them by id.

-- +goose Up
DROP INDEX file_assets_created_at_id_idx;

-- +goose Down
CREATE INDEX file_assets_created_at_id_idx ON file_assets (created_at, id) WHERE deleted_at IS NULL AND bound_at IS NULL;
