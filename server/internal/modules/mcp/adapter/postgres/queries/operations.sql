-- name: ReserveKey :execrows
INSERT INTO mcp_operation_keys(fingerprint) VALUES(sqlc.arg(fingerprint))
ON CONFLICT(fingerprint) DO UPDATE SET reject_until=NULL
WHERE mcp_operation_keys.reject_until<=sqlc.arg(moment)::timestamptz;

-- name: RejectedKey :one
SELECT EXISTS(SELECT FROM mcp_operation_keys WHERE fingerprint=$1 AND reject_until>sqlc.arg(moment)::timestamptz);

-- name: AddOperation :one
INSERT INTO mcp_operations(id,fingerprint,user_id,workspace_id,connection_id,client_id,grant_id,grant_version,issuer,resource,
    tool,key_digest,args_digest,plan_digest,summary,plan,step_count,status,approval_required,high_risk,external,
    created_at,expires_at,updated_at,retain_until)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$22,$24)
RETURNING *;

-- name: AddSteps :exec
INSERT INTO mcp_operation_steps(operation_id,step)
SELECT sqlc.arg(operation_id)::uuid,n FROM generate_series(0,sqlc.arg(total)::integer-1) AS n;

-- name: FindIntent :one
SELECT * FROM mcp_operations WHERE fingerprint=$1;

-- name: ByOperation :one
SELECT * FROM mcp_operations WHERE id=$1;

-- name: ByOwner :one
SELECT * FROM mcp_operations WHERE user_id=$1 AND id=$2;

-- name: LockOwner :one
SELECT * FROM mcp_operations WHERE user_id=$1 AND id=$2 FOR UPDATE;

-- name: OwnedOperations :many
SELECT * FROM mcp_operations
WHERE user_id=$1 AND (sqlc.narg(connection_id)::uuid IS NULL OR connection_id=sqlc.narg(connection_id))
ORDER BY created_at DESC,id DESC LIMIT sqlc.arg(row_limit)::integer;

-- name: PendingOperations :many
SELECT * FROM mcp_operations
WHERE user_id=$1 AND status='approval_required' AND expires_at>sqlc.arg(moment)::timestamptz
ORDER BY created_at DESC,id DESC LIMIT sqlc.arg(row_limit)::integer;

-- name: BindApproval :execrows
UPDATE mcp_operations SET
 approved_user_id=user_id,approved_session_id=sqlc.arg(session_id)::uuid,browser_key=sqlc.arg(browser_key)::text,browser_epoch=sqlc.arg(browser_epoch)::bigint
WHERE user_id=sqlc.arg(owner_id) AND id=sqlc.arg(id) AND plan_digest=sqlc.arg(plan_digest)
 AND status='approval_required' AND expires_at>sqlc.arg(moment)::timestamptz
 AND (approved_user_id IS NULL OR (approved_user_id=user_id AND approved_session_id=sqlc.arg(session_id)::uuid
 AND browser_key=sqlc.arg(browser_key)::text AND browser_epoch=sqlc.arg(browser_epoch)::bigint));

-- name: DecideApproval :execrows
UPDATE mcp_operations SET status=sqlc.arg(status),approved_at=sqlc.narg(approved_at),approval_expires_at=sqlc.narg(approval_expires_at),
 plan=CASE WHEN sqlc.arg(status)::text='failed' THEN NULL ELSE plan END,
 failure_code=CASE WHEN sqlc.arg(status)::text='failed' THEN 'rejected' ELSE '' END,
 updated_at=sqlc.arg(moment)::timestamptz
WHERE id=sqlc.arg(id) AND user_id=sqlc.arg(owner_id) AND plan_digest=sqlc.arg(plan_digest)
 AND status='approval_required' AND expires_at>sqlc.arg(moment)::timestamptz AND approved_user_id=user_id;

-- name: ClaimOperation :one
UPDATE mcp_operations SET status='pending',lease_epoch=lease_epoch+1,lease_until=sqlc.arg(until_time)::timestamptz,
 updated_at=sqlc.arg(moment)::timestamptz,failure_code=''
WHERE id=sqlc.arg(id) AND status IN ('prepared','partial') AND plan IS NOT NULL AND expires_at>sqlc.arg(moment)::timestamptz
 AND (NOT approval_required OR approval_expires_at>sqlc.arg(moment)::timestamptz)
RETURNING *;

-- name: RenewOperation :execrows
UPDATE mcp_operations SET lease_until=sqlc.arg(until_time)::timestamptz,updated_at=sqlc.arg(moment)::timestamptz
WHERE id=sqlc.arg(id) AND lease_epoch=sqlc.arg(lease_epoch) AND status='pending' AND lease_until>sqlc.arg(moment)::timestamptz
 AND expires_at>sqlc.arg(moment)::timestamptz AND (NOT approval_required OR approval_expires_at>sqlc.arg(moment)::timestamptz)
 AND lease_until<=sqlc.arg(until_time)::timestamptz;

-- name: ShareLease :one
SELECT id FROM mcp_operations WHERE id=$1 FOR SHARE;

-- name: LockLease :one
SELECT * FROM mcp_operations WHERE id=$1 FOR UPDATE;

-- name: LockReceipt :one
SELECT operation_id FROM mcp_operation_steps WHERE operation_id=$1 AND step=$2 AND committed_at IS NULL FOR UPDATE;

-- name: OperationSteps :many
SELECT * FROM mcp_operation_steps WHERE operation_id=ANY(sqlc.arg(operations)::uuid[]) ORDER BY operation_id,step;

-- name: SaveStep :execrows
UPDATE mcp_operation_steps AS s SET status=sqlc.arg(result)::text,code=sqlc.arg(code),revision=sqlc.arg(revision),
 sequence_no=sqlc.arg(sequence_no),fields=sqlc.arg(fields),events=sqlc.arg(events),subscriptions=sqlc.arg(subscriptions),
 bindings=sqlc.arg(bindings),versions=sqlc.arg(versions),affected=sqlc.arg(affected),
 target_ids=sqlc.arg(target_ids),unchanged_ids=sqlc.arg(unchanged_ids),
 relation_targets=sqlc.arg(relation_targets),relation_ids=sqlc.arg(relation_ids),
 resource_ids=sqlc.arg(resource_ids),committed_at=sqlc.arg(moment)::timestamptz,lease_epoch=sqlc.arg(epoch)::bigint
WHERE s.operation_id=sqlc.arg(operation_id) AND s.step=sqlc.arg(step) AND s.committed_at IS NULL
 AND EXISTS (
 SELECT FROM mcp_operations AS o WHERE o.id=s.operation_id AND o.status='pending' AND o.lease_epoch=sqlc.arg(epoch)::bigint
 AND o.lease_until>sqlc.arg(moment)::timestamptz AND o.expires_at>sqlc.arg(moment)::timestamptz
 AND (NOT o.approval_required OR o.approval_expires_at>sqlc.arg(moment)::timestamptz)
 );

-- name: SettleLease :execrows
UPDATE mcp_operations SET status=sqlc.arg(status),lease_until=NULL,plan=CASE WHEN sqlc.arg(erase)::boolean THEN NULL ELSE plan END,
 failure_code=sqlc.arg(failure_code),updated_at=sqlc.arg(moment)::timestamptz,retain_until=sqlc.arg(retain_until)
WHERE id=sqlc.arg(id) AND status='pending' AND lease_epoch=sqlc.arg(lease_epoch);

-- name: FenceLost :one
WITH lost AS MATERIALIZED (
 SELECT id,lease_epoch FROM mcp_operations WHERE status='pending' AND lease_until<=sqlc.arg(moment)::timestamptz
 ORDER BY lease_until,id LIMIT 1 FOR UPDATE SKIP LOCKED
)
UPDATE mcp_operations AS o SET lease_epoch=o.lease_epoch+1
FROM lost WHERE o.id=lost.id AND o.lease_epoch=lost.lease_epoch AND o.status='pending' AND o.lease_until<=sqlc.arg(moment)::timestamptz
RETURNING o.*;

-- name: ErasePlans :execrows
WITH gone AS MATERIALIZED (
 SELECT id FROM mcp_operations WHERE status IN ('prepared','partial','approval_required') AND plan IS NOT NULL
 AND (expires_at<=sqlc.arg(moment)::timestamptz OR approval_expires_at<=sqlc.arg(moment)::timestamptz)
 ORDER BY expires_at,id LIMIT sqlc.arg(batch)::integer FOR UPDATE SKIP LOCKED
)
UPDATE mcp_operations AS o SET status=CASE WHEN status='partial' THEN 'partial' ELSE 'failed' END,plan=NULL,failure_code='expired'
FROM gone WHERE o.id=gone.id;

-- name: RetireOperations :execrows
WITH gone AS MATERIALIZED (
 SELECT o.id FROM mcp_operations AS o WHERE o.status<>'pending' AND o.retain_until<=sqlc.arg(moment)::timestamptz
 ORDER BY o.retain_until,o.id LIMIT sqlc.arg(batch)::integer FOR UPDATE SKIP LOCKED
), removed AS (
 DELETE FROM mcp_operations AS o USING gone WHERE o.id=gone.id RETURNING o.fingerprint,o.retain_until
)
UPDATE mcp_operation_keys AS k SET reject_until=removed.retain_until+interval '720 hours'
FROM removed WHERE k.fingerprint=removed.fingerprint;

-- name: ForgetKeys :execrows
WITH gone AS MATERIALIZED (
 SELECT fingerprint FROM mcp_operation_keys WHERE reject_until<=sqlc.arg(moment)::timestamptz
 ORDER BY reject_until,fingerprint LIMIT sqlc.arg(batch)::integer FOR UPDATE SKIP LOCKED
)
DELETE FROM mcp_operation_keys AS k USING gone WHERE k.fingerprint=gone.fingerprint;
