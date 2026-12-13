/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import type { Database } from "../db";

// Reads of K15's drills (M8 P7b spec §2.9, §2.11): a restored server's database, read as its superuser, and its storage
// root. Every moment compared is the database's (at is a time the database gave, as text), never the test process's:
// created_at and finalized_at are the database's and nerve's clocks, and Docker Desktop's virtual machine may drift
// from the host (re-122 o3). A restored river_job holds the old server's jobs too, so the jobs read are those created
// after at (re-122 o2).

/** A delivery waiting in webhook_deliveries: whether its next attempt is still to come is by the database's clock. */
export interface PendingDelivery {
  id: string;
  event_type: string;
  attempts: number;
  next_attempt_at: string;
  /** next_attempt_at is after the database's now(). */
  later: boolean;
}

/** The deliveries of the webhook of webhookId waiting in webhook_deliveries, by their next attempt. */
export async function pendingDeliveriesOf(db: Database, webhookId: string): Promise<PendingDelivery[]> {
  return db.query<PendingDelivery>(
    `SELECT id::text AS id, event_type, attempts::int AS attempts, next_attempt_at::text AS next_attempt_at,
            next_attempt_at > now() AS later
       FROM webhook_deliveries WHERE webhook_id = $1 ORDER BY next_attempt_at, id`,
    [webhookId]
  );
}

/** The chain of the webhook of webhookId: its token, null when no chain runs, and when its first row comes due. */
export async function chainOf(
  db: Database,
  webhookId: string
): Promise<{ chain_id: string | null; wake_at: string | null }> {
  const [row] = await db.query<{ chain_id: string | null; wake_at: string | null }>(
    "SELECT chain_id::text AS chain_id, wake_at::text AS wake_at FROM webhooks WHERE id = $1",
    [webhookId]
  );
  if (!row) throw new Error(`the database holds no webhook ${webhookId}`);
  return row;
}

/** A job of River's: when it was created and finalized, by the database's clock. */
export interface Job {
  id: number;
  state: string;
  created_at: string;
  finalized_at: string | null;
}

const jobColumns =
  "id::int AS id, state::text AS state, created_at::text AS created_at, finalized_at::text AS finalized_at";

/** The jobs of kind created after at, in any state, by id. */
export async function jobsCreatedAfter(db: Database, kind: string, at: string): Promise<Job[]> {
  return db.query<Job>(
    `SELECT ${jobColumns} FROM river_job WHERE kind = $1 AND created_at > $2::timestamptz ORDER BY id`,
    [kind, at]
  );
}

/** The jobs of kind created after at and completed, by when they finished. */
export async function completedJobsAfter(db: Database, kind: string, at: string): Promise<Job[]> {
  return db.query<Job>(
    `SELECT ${jobColumns} FROM river_job WHERE kind = $1 AND created_at > $2::timestamptz AND state = 'completed'
      ORDER BY finalized_at, id`,
    [kind, at]
  );
}

/** The objects under the local storage root root, by key: each a directory of objects/ with its data file. */
export function objectFilesOf(root: string): string[] {
  const objects = path.join(root, "objects");
  if (!existsSync(objects)) return [];
  return readdirSync(objects)
    .filter((key) => existsSync(path.join(objects, key, "data")))
    .toSorted();
}

/**
 * The files of the database whose object is not under root: each row with a final object (file_assets'
 * storage_metadata.final) whose key has no data file there. A backup that copied the files before the database leaves
 * such rows (README 备份与恢复: the database first).
 */
export async function assetsWithoutObject(db: Database, root: string): Promise<{ id: string; key: string }[]> {
  const rows = await db.query<{ id: string; key: string }>(
    `SELECT id::text AS id, storage_metadata->'final'->>'key' AS key FROM file_assets
      WHERE storage_metadata->'final' <> 'null'::jsonb ORDER BY id`
  );
  const stored = new Set(objectFilesOf(root));
  return rows.filter(({ key }) => !stored.has(key));
}
