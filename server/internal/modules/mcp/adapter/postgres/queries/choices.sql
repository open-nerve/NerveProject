-- name: SaveChoice :exec
INSERT INTO mcp_choices(id, ciphertext, created_at, expires_at) VALUES ($1, $2, $3, $4);

-- name: ConsumeChoice :one
DELETE FROM mcp_choices WHERE id=$1 AND expires_at > sqlc.arg(moment)::timestamptz
RETURNING ciphertext;

-- name: EraseChoices :execrows
DELETE FROM mcp_choices WHERE id IN (
 SELECT id FROM mcp_choices WHERE expires_at<=sqlc.arg(moment)::timestamptz
 ORDER BY expires_at,id LIMIT sqlc.arg(batch)::integer
);
