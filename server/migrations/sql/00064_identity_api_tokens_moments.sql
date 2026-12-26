-- A token's two moments are named as every other is: when a thing expires is its expires_at, and expired_at read as a
-- moment already past; a moment ends in _at. No index and no constraint names either column.

-- +goose Up
ALTER TABLE api_tokens RENAME COLUMN expired_at TO expires_at;
ALTER TABLE api_tokens RENAME COLUMN last_used TO last_used_at;

-- +goose Down
ALTER TABLE api_tokens RENAME COLUMN last_used_at TO last_used;
ALTER TABLE api_tokens RENAME COLUMN expires_at TO expired_at;
