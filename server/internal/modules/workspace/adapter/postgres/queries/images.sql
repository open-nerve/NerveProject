-- name: LockImageReferenceOwners :many
-- The first step of letting go of assets about to be purged (postgres.DetachReferences): the workspaces whose logo is one of
-- them, deleted ones too, FOR NO KEY UPDATE in id order.
SELECT id FROM workspaces
WHERE logo_asset_id = ANY (sqlc.arg(asset_ids)::uuid[])
ORDER BY id
FOR NO KEY UPDATE;

-- name: DetachImageReferences :exec
-- The second step, under those locks. It is no change of the workspace by anyone, so its audit columns stay.
UPDATE workspaces
SET logo_asset_id = NULL
WHERE logo_asset_id = ANY (sqlc.arg(asset_ids)::uuid[]);
