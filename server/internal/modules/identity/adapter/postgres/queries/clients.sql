-- name: RegisterOAuthClient :execrows
-- A finite set of unique slots bounds registrations across replicas, including
-- concurrent requests. A collision never replaces another client's registration.
INSERT INTO oauth_clients (id, slot, name, redirect_uris, scopes, created_at)
SELECT sqlc.arg(id)::text, s.n, sqlc.arg(name)::text, sqlc.arg(redirect_uris)::text[], sqlc.arg(scopes)::text[], sqlc.arg(created_at)::timestamptz
FROM generate_series(1,256) AS s(n)
WHERE NOT EXISTS (SELECT 1 FROM oauth_clients c WHERE c.slot = s.n)
ORDER BY s.n
LIMIT 1
ON CONFLICT DO NOTHING;

-- name: RegisteredOAuthClient :one
SELECT id, name, redirect_uris, scopes
FROM oauth_clients
WHERE id = sqlc.arg(id) AND disabled_at IS NULL;
