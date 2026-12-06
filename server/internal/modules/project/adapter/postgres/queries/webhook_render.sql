-- name: WebhookProjectRow :one
-- A webhook render's project (M8 P2c spec 2.9, R7): its workspace, whether it is public and whether it is deleted;
-- archived or not, deleted or not, without a lock, in the transaction of the caller, the webhook worker's read-only
-- snapshot. And whether the reader was its active member at its deletion: his row active and deleted with the project,
-- at its moment, as deleting a project leaves the rows of its members, ended ones too (DeleteProjects,
-- DeleteProjectMembers); never for an undeleted project. A member ended before the deletion is not active; a row
-- deleted at another moment is not the deletion's.
SELECT p.workspace_id, p.network, (p.deleted_at IS NOT NULL)::boolean AS deleted,
       EXISTS (SELECT 1 FROM project_members m
               WHERE m.project_id = p.id AND m.member_id = sqlc.arg(reader) AND m.is_active
                 AND m.deleted_at = p.deleted_at) AS member_at_deletion
FROM projects p
WHERE p.id = sqlc.arg(id);
