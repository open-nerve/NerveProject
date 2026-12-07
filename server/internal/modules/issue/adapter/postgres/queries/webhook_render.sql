-- name: WebhookIssueRow :one
-- A webhook render's work item (M8 P2c spec 2.9): its workspace, project and creator, which issue.read and the guest
-- rule decide on, and whether it is deleted; archived or not, deleted or not, without a lock, in the transaction of the
-- caller, the webhook worker's read-only snapshot. Its project is read whether deleted or not: the Authorizer refuses it.
SELECT workspace_id, project_id, created_by_id, (deleted_at IS NOT NULL)::boolean AS deleted
FROM issues
WHERE id = sqlc.arg(id);

-- name: WebhookCommentRow :one
-- A webhook render's comment (M8 P2c spec 2.9): the work item it is on, and that work item's workspace, project and
-- creator, whose row decides on the comment (M8 design 3.6's table); deleted when the comment or its work item is. Deleted
-- or not, without a lock, as WebhookIssueRow.
SELECT i.workspace_id, i.project_id, i.id AS issue_id, i.created_by_id,
       (c.deleted_at IS NOT NULL OR i.deleted_at IS NOT NULL)::boolean AS deleted
FROM issue_comments c
JOIN issues i ON i.id = c.issue_id
WHERE c.id = sqlc.arg(id);
