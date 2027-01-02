-- Run as the database owner, on the isolated RESTORED database only, after
-- migration and before starting any server. Keep egress and delivery off.
-- Do not run during ordinary upgrades or temporary feature disablement.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

-- An active application can issue a new credential after this transaction.
-- Fail closed if another client is still connected, even an idle pool.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_database WHERE datname=current_database() AND datdba=current_user::regrole
    ) OR EXISTS (
        SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()
            -- Owners without pg_read_all_stats see NULL for other roles.
            AND (backend_type='client backend' OR backend_type IS NULL)
    ) THEN
        RAISE EXCEPTION 'requires exclusive offline access by the restored database owner';
    END IF;
END $$;
LOCK TABLE oauth_browsers, oauth_grants, oauth_credentials, mcp_operations,
    mcp_operation_steps, mcp_file_reservations, mcp_choices IN ACCESS EXCLUSIVE MODE;

-- Browser removal cascades to consent interactions and recent-verification
-- proofs. Keep grant history (including one-time workspace creation records).
DELETE FROM oauth_browsers;
UPDATE oauth_credentials SET consumed_at=now() WHERE consumed_at IS NULL;
WITH revoked AS (
    UPDATE oauth_grants SET revoked_at=now() WHERE revoked_at IS NULL
    RETURNING user_id, connection_id
)
INSERT INTO delegation_events(id, actor_id, connection_id, event, created_at)
SELECT uuidv7(), user_id, connection_id, 'invalidated', now() FROM revoked;

-- A snapshot can precede an external effect or a committed transaction on
-- the original server. Never resume a lease restored from it. A complete
-- set of receipts proves completion. Anything missing in flight requires
-- reconciliation on the original installation, even if zero receipts exist.
WITH facts AS (
    SELECT o.id, o.status AS previous, count(s.committed_at) AS receipts,
           bool_or(s.status='ok') AS changed
    FROM mcp_operations o
    LEFT JOIN mcp_operation_steps s ON s.operation_id=o.id
    WHERE o.status IN ('prepared','approval_required','pending')
    GROUP BY o.id
), closed AS (
    UPDATE mcp_operations o
    SET status=CASE
            WHEN f.receipts=o.step_count AND f.changed THEN 'ok'
            WHEN f.receipts=o.step_count THEN 'unchanged'
            WHEN f.previous='pending' OR f.receipts>0 THEN 'unknown'
            ELSE 'failed'
        END,
        failure_code=CASE WHEN f.receipts=o.step_count THEN '' ELSE 'restored' END,
        lease_epoch=o.lease_epoch+1, lease_until=NULL, updated_at=now()
    FROM facts f WHERE f.id=o.id
    RETURNING o.*
)
INSERT INTO mcp_operation_events(id,actor_id,connection_id,operation_id,grant_id,grant_version,
    claim_accepted,tool,action,kind,event,step,affected,plan_digest,created_at)
SELECT uuidv7(),user_id,connection_id,id,grant_id,grant_version,false,tool,'','settlement',
    status,0,0,plan_digest,now() FROM closed;

-- Preserve steps, their original epochs, audit, and deduplication keys.
-- This also retires resumable partial plans and bindings on settled rows.
UPDATE mcp_operations
SET plan=NULL, approved_user_id=NULL, approved_session_id=NULL, browser_key=NULL, browser_epoch=NULL,
    approved_at=NULL, approval_expires_at=NULL, expires_at=least(expires_at,now())
WHERE plan IS NOT NULL OR approved_session_id IS NOT NULL OR expires_at>now();
DELETE FROM mcp_choices;
UPDATE mcp_file_reservations SET lease_until=now() WHERE lease_until>now();

DO $$
BEGIN
    IF EXISTS (SELECT FROM oauth_grants WHERE revoked_at IS NULL)
       OR EXISTS (SELECT FROM oauth_credentials WHERE consumed_at IS NULL)
       OR EXISTS (SELECT FROM oauth_interactions) OR EXISTS (SELECT FROM oauth_proofs)
       OR EXISTS (SELECT FROM mcp_operations WHERE status IN ('pending','prepared','approval_required')
           OR plan IS NOT NULL OR approved_session_id IS NOT NULL OR lease_until IS NOT NULL)
       OR EXISTS (SELECT FROM mcp_choices)
       OR EXISTS (SELECT FROM mcp_file_reservations WHERE lease_until>now())
    THEN
        RAISE EXCEPTION 'restored authorizations or operations are still live';
    END IF;
END $$;
COMMIT;

-- Only counts, no URLs, protected values or payloads. Keep egress blocked
-- during review. The normal disabled webhook relink discards the backlog.
SELECT (SELECT count(*) FROM oauth_grants WHERE revoked_at IS NULL) AS active,
       (SELECT count(*) FROM mcp_operations WHERE lease_until IS NOT NULL) AS leased,
       (SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL) AS committed_steps,
       (SELECT count(*) FROM mcp_operations WHERE status IN ('unknown','partial')) AS reconcile,
       (SELECT count(*) FROM webhook_deliveries) AS queued_deliveries,
       (SELECT count(*) FROM river_job WHERE kind IN ('issue.crawl_link','planning.crawl_link')
          AND state NOT IN ('cancelled','completed','discarded')) AS queued_previews;
