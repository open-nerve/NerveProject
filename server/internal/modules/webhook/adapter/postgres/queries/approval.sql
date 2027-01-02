-- name: WebhookGeneration :one
-- Freeze the physical version inside a short-lived review, including an
-- otherwise indistinguishable same-timestamp rotation. Never read key bytes.
SELECT xmin::text AS generation FROM webhooks WHERE id = sqlc.arg(id) AND deleted_at IS NULL;
