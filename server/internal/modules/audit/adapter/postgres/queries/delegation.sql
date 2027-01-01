-- name: RecordDelegation :exec
INSERT INTO delegation_events(id,actor_id,connection_id,event,created_at,request_id) VALUES($1,$2,$3,$4,$5,$6);

-- name: ExpireDelegationEvents :execrows
WITH expired AS MATERIALIZED (
    SELECT expire.id FROM delegation_events expire WHERE expire.created_at<sqlc.arg(before_time) ORDER BY expire.created_at LIMIT sqlc.arg(batch) FOR UPDATE SKIP LOCKED
)
DELETE FROM delegation_events AS t
USING expired
WHERE t.id = expired.id;
