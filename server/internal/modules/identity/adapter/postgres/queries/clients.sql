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

-- name: ActiveClientBindings :many
-- Unbound browser requests count too. Never depend on a user having
-- presented the request before the policy was withdrawn.
SELECT g.client_id, g.client_digest FROM oauth_grants AS g
 WHERE g.issuer = sqlc.arg(issuer) AND g.revoked_at IS NULL AND g.expires_at > sqlc.arg(at_time)
UNION
SELECT i.request->>'ClientID' AS client_id, i.request->>'ClientDigest' AS client_digest FROM oauth_interactions AS i
 WHERE i.request->>'Issuer' = sqlc.arg(issuer) AND i.decided_at IS NULL AND i.expires_at > sqlc.arg(at_time)
ORDER BY client_id,client_digest;

-- name: RetireClientInteractions :exec
UPDATE oauth_interactions SET decided_at = sqlc.arg(at_time), csrf_hash = NULL
 WHERE request->>'Issuer' = sqlc.arg(issuer)::text AND request->>'ClientID' = sqlc.arg(client_id)::text
   AND request->>'ClientDigest' = sqlc.arg(client_digest)::text AND decided_at IS NULL;

-- name: RetireClientGrants :many
UPDATE oauth_grants SET revoked_at = sqlc.arg(at_time)
 WHERE issuer = sqlc.arg(issuer) AND client_id = sqlc.arg(client_id)
   AND client_digest = sqlc.arg(client_digest) AND revoked_at IS NULL AND expires_at > sqlc.arg(at_time)
RETURNING user_id, connection_id;
