-- name: LabelDetachments :many
-- Same predicate as DetachLabels. Deleted/archived owners do not exempt
-- a live binding from that cascade. Return only the binding's identity.
SELECT id FROM issue_labels
WHERE label_id = ANY(sqlc.arg(label_ids)::uuid[]) AND deleted_at IS NULL
ORDER BY id;
