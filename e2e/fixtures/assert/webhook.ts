import type { Database } from "../db";

// Database reads of the webhook stories (M8 design 2 K1, K6, K7, K9; M8 P6 spec §2.10). A story's API version
// (k1-webhooks.spec.ts, k2-webhook-delivery.spec.ts) and its page version (k12-webhook-pages.spec.ts,
// k12-webhook-detail-pages.spec.ts) call the same function (M8 P6 spec R7); each compares what it reads with what its
// own steps wrote.

/** A webhook as nerve holds it (webhookRowOf). */
export interface WebhookRow {
  url: string;
  owner_id: string;
  /** The account that last wrote it: its creator, or the admin who last changed it or gave it a new secret. */
  updated_by_id: string | null;
  project: boolean;
  issue: boolean;
  cycle: boolean;
  module: boolean;
  issue_comment: boolean;
  is_active: boolean;
  /** Why nerve turned it off; null while it is on, and when an admin turned it off. */
  disabled_reason: string | null;
  deleted: boolean;
}

/**
 * K6: the webhook of id, deleted or not, as nerve holds it: its URL, its owner and the account that last wrote it, its
 * five kinds, whether it is on and why nerve turned it off, and whether it is deleted. Another admin's change, or his
 * new secret, makes him its owner and keeps that reason (M8 design 3.6).
 */
export async function webhookRowOf(db: Database, id: string): Promise<WebhookRow> {
  const [row] = await db.query<WebhookRow>(
    `SELECT url, owner_id, updated_by_id, project, issue, cycle, module, issue_comment, is_active, disabled_reason,
       deleted_at IS NOT NULL AS deleted FROM webhooks WHERE id = $1`,
    [id]
  );
  if (!row) throw new Error(`nerve holds no webhook ${id}`);
  return row;
}

/**
 * K9: the undeleted webhooks of the workspace of slug, their ids and URLs, by URL. A refused creation has no id to read
 * by: what it left is read here, a row or none (M8 P6 spec §2.10).
 */
export async function webhooksOf(db: Database, slug: string): Promise<{ id: string; url: string }[]> {
  return db.query<{ id: string; url: string }>(
    `SELECT h.id, h.url FROM webhooks h JOIN workspaces w ON w.id = h.workspace_id
      WHERE w.slug = $1 AND h.deleted_at IS NULL ORDER BY h.url, h.id`,
    [slug]
  );
}

/** K1: nerve's record of a webhook's secret: sealed, its bytes none of the secret's, as it is or decoded. */
export async function secretSealedOf(db: Database, id: string, secret: string) {
  const raw = Buffer.from(secret.slice("nrv_whs_".length), "base64url");
  const [row] = await db.query(
    `SELECT octet_length(secret_ciphertext) > 0 AS sealed,
            position(convert_to($2, 'UTF8') IN secret_ciphertext) = 0 AND position($3::bytea IN secret_ciphertext) = 0
              AS plain_absent
       FROM webhooks WHERE id = $1`,
    [id, secret, raw]
  );
  return row;
}

/**
 * K7: the rows of the delivery log of the webhook of webhookId, whoever may read them, by the moment each was written:
 * the owner each was rendered for, and what the receiver answered (M8 design 3.7).
 */
export async function deliveryLogsOf(
  db: Database,
  webhookId: string
): Promise<{ owner_id: string; response_status: number | null }[]> {
  return db.query<{ owner_id: string; response_status: number | null }>(
    "SELECT owner_id, response_status FROM webhook_logs WHERE webhook_id = $1 ORDER BY created_at, id",
    [webhookId]
  );
}
