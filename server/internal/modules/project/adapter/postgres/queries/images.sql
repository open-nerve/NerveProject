-- name: LockImageReferenceOwners :many
-- The first step of letting go of assets about to be purged (postgres.DetachReferences): the projects whose cover is one of
-- them, deleted ones too, FOR NO KEY UPDATE in id order.
SELECT id FROM projects
WHERE cover_image_asset_id = ANY (sqlc.arg(asset_ids)::uuid[])
ORDER BY id
FOR NO KEY UPDATE;

-- name: DetachImageReferences :exec
-- The second step, under those locks. It is no change of the project by anyone, so its audit columns stay.
UPDATE projects
SET cover_image_asset_id = NULL
WHERE cover_image_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]);
