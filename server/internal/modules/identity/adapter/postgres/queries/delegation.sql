-- name: RegisterBrowser :one
INSERT INTO oauth_browsers (locator, generation, touched_at)
VALUES ($1,1,$2) ON CONFLICT (locator) DO UPDATE SET touched_at=EXCLUDED.touched_at
RETURNING *;

-- name: BindBrowser :one
UPDATE oauth_browsers
SET user_id = sqlc.arg(account)::uuid, session_id = sqlc.arg(session)::uuid, touched_at = sqlc.arg(now),
    generation = CASE WHEN user_id IS NULL OR session_id = sqlc.arg(session)::uuid THEN generation ELSE generation+1 END
WHERE locator = sqlc.arg(locator) AND (sqlc.arg(login)::boolean OR user_id IS NULL OR
      (user_id = sqlc.arg(account)::uuid AND session_id = sqlc.arg(session)::uuid))
RETURNING *;

-- name: ApprovalBrowser :one
SELECT * FROM oauth_browsers WHERE locator = $1;

-- name: ShareBrowser :one
SELECT * FROM oauth_browsers WHERE locator = $1 FOR SHARE;

-- name: ShareDelegationSession :one
-- Serialize with logout and refresh-token reuse, which can revoke this
-- credential without first taking the account lock.
SELECT id FROM auth_sessions WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
AND revoked_at IS NULL AND expires_at > sqlc.arg(now) FOR SHARE;

-- name: CreateInteraction :exec
INSERT INTO oauth_interactions(handle_hash,browser,generation,request,expires_at)
VALUES ($1,$2,$3,$4,$5);

-- name: Interaction :one
SELECT * FROM oauth_interactions WHERE handle_hash = $1;

-- name: LockInteraction :one
SELECT * FROM oauth_interactions WHERE handle_hash = $1 FOR UPDATE;

-- name: PresentInteraction :execrows
UPDATE oauth_interactions SET user_id=sqlc.arg(account)::uuid, session_id=sqlc.arg(session)::uuid, csrf_hash=sqlc.arg(csrf_hash)
WHERE handle_hash=sqlc.arg(handle_hash) AND decided_at IS NULL AND expires_at>sqlc.arg(now)
AND (session_id IS NULL OR session_id=sqlc.arg(session)::uuid);

-- name: ConsumeInteraction :execrows
UPDATE oauth_interactions SET decided_at=sqlc.arg(now),csrf_hash=NULL
WHERE handle_hash=sqlc.arg(handle_hash) AND csrf_hash=sqlc.arg(csrf_hash)
AND decided_at IS NULL AND expires_at>sqlc.arg(now);

-- name: SupersedeConsents :exec
-- The account lock serializes all presentations and browser decisions.
-- Invalidate the previous windows even if the visible list later becomes
-- identical. A proof includes this handle and cannot outlive the interaction.
UPDATE oauth_interactions SET decided_at=sqlc.arg(now),csrf_hash=NULL
WHERE user_id=sqlc.arg(account)::uuid AND request->>'ClientID'=sqlc.arg(client)::text
AND decided_at IS NULL;

-- name: CreateProof :exec
INSERT INTO oauth_proofs(proof_hash,browser,generation,user_id,session_id,intent,expires_at)
VALUES($1,$2,$3,$4,$5,$6,$7);

-- name: ConsumeProof :execrows
DELETE FROM oauth_proofs WHERE proof_hash=$1 AND browser=$2 AND generation=$3
AND user_id=$4 AND session_id=$5 AND intent=$6 AND expires_at>$7;

-- name: CreateGrant :exec
INSERT INTO oauth_grants(id,connection_id,version,user_id,client_id,client_digest,issuer,resource,
redirect_uri,workspace_id,membership_epoch,selection,created_at,expires_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14);

-- name: ListGrants :many
SELECT * FROM oauth_grants WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>$2 ORDER BY created_at,id;

-- name: GetGrant :one
SELECT g.* FROM oauth_grants g JOIN users u ON u.id=g.user_id WHERE g.id=$1 AND u.is_active;

-- name: LockGrant :one
SELECT * FROM oauth_grants WHERE id=$1 FOR UPDATE;

-- name: ShareGrant :one
SELECT g.* FROM oauth_grants g JOIN users u ON u.id=g.user_id
WHERE g.id=$1 AND u.is_active FOR SHARE OF g;

-- name: RevokeGrant :execrows
UPDATE oauth_grants SET revoked_at=$2 WHERE id=$1 AND revoked_at IS NULL;

-- name: InvalidateGrants :many
WITH ordered AS MATERIALIZED (
 SELECT g.id FROM oauth_grants g WHERE g.user_id=$1 AND g.revoked_at IS NULL ORDER BY g.id FOR UPDATE
)
UPDATE oauth_grants AS t SET revoked_at=$2 FROM ordered WHERE t.id=ordered.id RETURNING t.connection_id;

-- name: ShortenGrant :execrows
UPDATE oauth_grants SET expires_at=$2 WHERE id=$1 AND revoked_at IS NULL AND expires_at>=$2;

-- name: InvalidateBrowsers :exec
WITH ordered AS MATERIALIZED (
 SELECT b.locator FROM oauth_browsers b WHERE b.user_id=$1 ORDER BY b.locator FOR UPDATE
)
UPDATE oauth_browsers AS t SET generation=t.generation+1 FROM ordered WHERE t.locator=ordered.locator;

-- name: TouchGrant :exec
UPDATE oauth_grants SET last_used_at=$2 WHERE id=$1 AND revoked_at IS NULL;

-- name: AddProjectLimits :execrows
INSERT INTO oauth_project_limits (grant_id,project_id,membership_epoch,own_only,rights)
VALUES ($1,$2,$3,$4,$5) ON CONFLICT (grant_id,project_id) DO NOTHING;

-- name: ListProjectLimits :many
SELECT * FROM oauth_project_limits WHERE grant_id=$1 ORDER BY project_id;

-- name: CreateCredential :exec
INSERT INTO oauth_credentials(digest,grant_id,kind,family_id,scope,challenge,session_id,expires_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8);

-- name: GetCredential :one
SELECT c.* FROM oauth_credentials c
JOIN oauth_grants g ON g.id=c.grant_id JOIN users u ON u.id=g.user_id
WHERE c.digest=$1 AND u.is_active;

-- name: ConsumeCredential :execrows
UPDATE oauth_credentials SET consumed_at=sqlc.arg(now)
WHERE digest=sqlc.arg(digest) AND consumed_at IS NULL AND expires_at>sqlc.arg(now);

-- name: CleanInteractions :execrows
WITH expired AS MATERIALIZED (
    SELECT expire.handle_hash FROM oauth_interactions expire WHERE expire.expires_at <= sqlc.arg(now) ORDER BY expire.expires_at LIMIT sqlc.arg(batch) FOR UPDATE SKIP LOCKED
)
DELETE FROM oauth_interactions AS t
USING expired
WHERE t.handle_hash = expired.handle_hash;

-- name: CleanProofs :execrows
WITH expired AS MATERIALIZED (
    SELECT expire.proof_hash FROM oauth_proofs expire WHERE expire.expires_at <= sqlc.arg(now) ORDER BY expire.expires_at LIMIT sqlc.arg(batch) FOR UPDATE SKIP LOCKED
)
DELETE FROM oauth_proofs AS t
USING expired
WHERE t.proof_hash = expired.proof_hash;

-- name: CleanGrants :execrows
WITH expired AS MATERIALIZED (
    SELECT expire.id FROM oauth_grants expire WHERE expire.expires_at <= sqlc.arg(before_time) ORDER BY expire.expires_at LIMIT sqlc.arg(batch) FOR UPDATE SKIP LOCKED
)
DELETE FROM oauth_grants AS t
USING expired
WHERE t.id = expired.id;

-- name: CleanBrowsers :execrows
WITH expired AS MATERIALIZED (
    SELECT b.locator FROM oauth_browsers b WHERE b.touched_at <= sqlc.arg(before_time)
 AND NOT EXISTS(SELECT 1 FROM oauth_interactions i WHERE i.browser=b.locator)
 AND NOT EXISTS(SELECT 1 FROM oauth_proofs p WHERE p.browser=b.locator)
 ORDER BY b.touched_at LIMIT sqlc.arg(batch) FOR UPDATE OF b SKIP LOCKED
)
DELETE FROM oauth_browsers AS t
USING expired
WHERE t.locator = expired.locator;

-- name: SpendCreation :execrows
INSERT INTO oauth_workspace_creations(grant_id, operation_id) VALUES ($1,$2)
ON CONFLICT DO NOTHING;

-- name: CreationUsed :one
SELECT EXISTS (SELECT FROM oauth_workspace_creations WHERE grant_id = $1);
