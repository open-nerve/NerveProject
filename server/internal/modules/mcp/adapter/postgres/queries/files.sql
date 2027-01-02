-- name: ReserveMCPFile :exec
INSERT INTO mcp_file_reservations (operation_id,target_id,candidate_id,lease_until) VALUES ($1,$2,$3,$4);

-- name: GetMCPFile :one
SELECT operation_id, target_id,candidate_id,lease_until FROM mcp_file_reservations WHERE operation_id=$1;
