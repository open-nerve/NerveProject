-- name: LockImageReferenceOwners :many
-- The first step of letting go of assets about to be purged (postgres.DetachReferences): the accounts whose avatar or
-- cover is one of them, FOR NO KEY UPDATE in id order.
SELECT id FROM users
WHERE avatar_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]) OR cover_image_asset_id = ANY (sqlc.arg(asset_ids)::uuid[])
ORDER BY id
FOR NO KEY UPDATE;

-- name: DetachImageReferences :exec
-- The second step, under those locks: of an account's two images, the ones that are among them. It is no change of the
-- account by anyone, so its audit columns stay.
UPDATE users
SET avatar_asset_id      = CASE WHEN avatar_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]) THEN NULL ELSE avatar_asset_id END,
    cover_image_asset_id = CASE WHEN cover_image_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]) THEN NULL
                                ELSE cover_image_asset_id END
WHERE avatar_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]) OR cover_image_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]);
