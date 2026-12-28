import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect } from "@playwright/test";

import type { Database } from "../db";

type StoredRow = { id: string; [column: string]: unknown };

/** Read-only snapshots retain full precision and all recovery/audit columns. */
export async function assetRows(db: Database, ids: string[]): Promise<StoredRow[]> {
  const rows = await db.query<{ row: StoredRow }>(
    "SELECT to_jsonb(a) AS row FROM file_assets a WHERE id=ANY($1::uuid[]) ORDER BY id",
    [ids]
  );
  expect(rows).toHaveLength(ids.length);
  return rows.map(({ row }) => row);
}

/**
 * F1: the stored row of the file id, as an upload left it: its kind (entity_type), the chosen name and size, whether
 * it is uploaded and whether it is bound to its host (M8 P6 spec §2.7).
 */
export async function expectStoredAsset(
  db: Database,
  id: string,
  want: { kind: string; name: string; size: number; uploaded: boolean; bound: boolean }
): Promise<void> {
  expect(
    await db.query(
      `SELECT entity_type AS kind, attributes->>'name' AS name, size::int AS size, is_uploaded AS uploaded,
      bound_at IS NOT NULL AS bound FROM file_assets WHERE id=$1`,
      [id]
    ),
    `the stored file ${id}`
  ).toEqual([want]);
}

/**
 * F2: every file row whose host is the work item issueId or one of its comments, by name, with its size and whether it
 * is uploaded; a refused file leaves no row, or a row never uploaded (M8 P6 spec §2.7).
 */
export async function expectIssueAssets(
  db: Database,
  issueId: string,
  want: { name: string; size: number; uploaded: boolean }[]
): Promise<void> {
  expect(
    await db.query(
      `SELECT attributes->>'name' AS name, size::int AS size, is_uploaded AS uploaded FROM file_assets
      WHERE issue_id=$1 ORDER BY attributes->>'name', id`,
      [issueId]
    ),
    `the files stored under the work item ${issueId}`
  ).toEqual(want);
}

/**
 * F4, F9: the file id is bound to the comment commentId, or to none (null) while it is a preparation: a comment's sent
 * files are bound to it, a refused send binds none (M8 P6 whole-branch review I5).
 */
export async function expectBoundToComment(db: Database, id: string, commentId: string | null): Promise<void> {
  expect(
    await db.query("SELECT comment_id FROM file_assets WHERE id=$1", [id]),
    `the comment the file ${id} is bound to`
  ).toEqual([{ comment_id: commentId }]);
}

/**
 * F13: how many file rows the accounts applied for (user_id), of every kind and host: every row a story's own accounts
 * can make, and none of another story's, which the suite's parallel workers write meanwhile; a refused write leaves it
 * as it was (M8 P6 spec §2.7; scoped by the whole-branch review M8).
 */
export async function assetCountOf(db: Database, accounts: string[]): Promise<number> {
  const [row] = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM file_assets WHERE user_id = ANY($1::uuid[])",
    [accounts]
  );
  return row!.n;
}

/**
 * F14: the file assetId of a deleted comment, uploaded by authorId, carries the comment's own deletion stamp, at the
 * same moment and by the same account, deleterId (M8 P6 spec §2.7).
 */
export async function expectCommentFileStamp(
  db: Database,
  assetId: string,
  authorId: string,
  deleterId: string
): Promise<void> {
  expect(
    await db.query(
      `SELECT a.created_by_id=$2 AS original_author, a.deleted_at=c.deleted_at AND a.updated_at=c.deleted_at
      AND a.deleted_by_id=c.updated_by_id AND a.updated_by_id=c.updated_by_id AS original_stamp,
      a.updated_by_id=$3 AS by_deleter FROM file_assets a JOIN issue_comments c ON c.id=a.comment_id WHERE a.id=$1`,
      [assetId, authorId, deleterId]
    ),
    `the deletion stamp of the comment's file ${assetId}`
  ).toEqual([{ original_author: true, original_stamp: true, by_deleter: true }]);
}

type StoredFileRow = { id: string; key: string; sha: string; bound: boolean; deleted: boolean };

/**
 * F18: the files of a deployment by id, as nerve holds them: each final's key and sha256, bound to its host and not
 * deleted, and the object under the storage root holding the same bytes. Returns the rows read, which a restart must
 * leave as they were (M8 P6 spec §2.8).
 */
export async function expectStoredFiles(
  db: Database,
  root: string,
  files: Map<string, Uint8Array>
): Promise<StoredFileRow[]> {
  const rows = await db.query<StoredFileRow>(
    `SELECT id, storage_metadata->'final'->>'key' AS key, storage_metadata->'final'->>'sha256' AS sha,
    bound_at IS NOT NULL AS bound, is_deleted AS deleted FROM file_assets WHERE id = ANY($1::uuid[]) ORDER BY id`,
    [[...files.keys()]]
  );
  expect(rows).toHaveLength(files.size);
  await Promise.all(
    rows.map(async (row) => {
      const bytes = files.get(row.id)!;
      expect(row.sha, `the sha256 of the stored file ${row.id}`).toBe(createHash("sha256").update(bytes).digest("hex"));
      expect(row, `the stored file ${row.id}`).toMatchObject({ bound: true, deleted: false });
      expect(await readFile(path.join(root, "objects", row.key, "data")), `the object of ${row.id}`).toEqual(bytes);
    })
  );
  return rows;
}

export function imageHTML(...ids: string[]): string {
  return `<p>Body</p>${ids.map((id) => `<image-component src="${id}"></image-component>`).join("")}`;
}

/** A live bound asset keeps its final and audit; only its elapsed staging lease is reclaimed. */
export async function expectRetainedBoundAssets(db: Database, before: StoredRow[], root: string) {
  expect(before.length).toBeGreaterThan(0);
  await Promise.all(
    before.map(async (previous) => {
      expect(previous).toMatchObject({
        bound_at: expect.any(String),
        is_uploaded: true,
        is_deleted: false,
        deleted_at: null,
      });
      const [row] = await assetRows(db, [previous.id]);
      const metadata = previous.storage_metadata as Record<string, unknown>;
      expect(row).toEqual({
        ...previous,
        storage_revision: Number(previous.storage_revision) + (metadata.staging ? 2 : 0),
        storage_metadata: { ...metadata, staging: null },
      });
      const final = metadata.final as { key: string; sha256: string };
      const bytes = await readFile(path.join(root, "objects", final.key, "data"));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(final.sha256);
    })
  );
}

/** An old unbound preparation expires even while its host is live; its final keeps the new 60d tombstone. */
export async function expectExpiredPreparations(db: Database, before: StoredRow[], root: string, startedAt: Date) {
  expect(before.length).toBeGreaterThan(0);
  const cutoffs = await db.query<{ cutoff: string }>(
    `SELECT to_jsonb((metadata->'output'->'cursor'->>'cutoff')::timestamptz) AS cutoff FROM river_job
      WHERE kind='asset.cleanup' AND state='completed' AND attempted_at>$1::timestamptz`,
    [startedAt.toISOString()]
  );
  expect(cutoffs.length).toBeGreaterThan(0);
  await Promise.all(
    before.map(async (previous) => {
      expect(previous).toMatchObject({ bound_at: null, is_uploaded: true, is_deleted: false, deleted_at: null });
      const [{ row } = { row: undefined }] = await db.query<{ row: StoredRow }>(
        "SELECT to_jsonb(a) AS row FROM file_assets a WHERE id=$1",
        [previous.id]
      );
      expect(row).toBeDefined();
      if (!row) throw new Error(`expired preparation disappeared: ${previous.id}`);
      expect(cutoffs.map(({ cutoff }) => cutoff)).toContain(row.deleted_at);
      const metadata = previous.storage_metadata as Record<string, unknown>;
      expect(metadata).toMatchObject({ candidates: [], origin: "upload", schema_version: 1 });
      expect(row).toEqual({
        ...previous,
        is_deleted: true,
        deleted_at: row.deleted_at,
        updated_at: row.deleted_at,
        deleted_by_id: null,
        updated_by_id: null,
        storage_revision: Number(previous.storage_revision) + 2,
        storage_metadata: { ...metadata, staging: null },
      });
      const final = metadata.final as { key: string; sha256: string };
      const bytes = await readFile(path.join(root, "objects", final.key, "data"));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(final.sha256);
    })
  );
}

/** Whether the deleted file of a deleted draft has the draft's deletion as its own: its moment and who did it. */
export function stampedByDraft(db: Database, assetId: string) {
  return db.query(
    "SELECT a.deleted_at=d.deleted_at AND a.updated_at=d.deleted_at AND a.updated_by_id=d.updated_by_id AS original_stamp FROM file_assets a JOIN draft_issues d ON d.id=a.draft_issue_id WHERE a.id=$1",
    [assetId]
  );
}

/** Whether the account shows the two images given, each its own, made by it, of the bytes given, bound as it was last written. */
export function accountImages(db: Database, userId: string, avatarId: string, coverId: string, sha256: string) {
  return db.query<{ valid: boolean }>(
    `SELECT u.avatar_asset_id=$2 AND u.cover_image_asset_id=$3
        AND a.bound_at=c.bound_at AND a.bound_at=u.updated_at AND a.updated_at=u.updated_at AND c.updated_at=u.updated_at
        AND a.created_by_id=u.id AND c.created_by_id=u.id AND a.user_id=u.id AND c.user_id=u.id
        AND a.scope_kind='user' AND c.scope_kind='user'
        AND a.storage_metadata->'final'->>'sha256'=$4 AND c.storage_metadata->'final'->>'sha256'=$4 AS valid
        FROM users u JOIN file_assets a ON a.id=u.avatar_asset_id JOIN file_assets c ON c.id=u.cover_image_asset_id WHERE u.id=$1`,
    [userId, avatarId, coverId, sha256]
  );
}

/** Whether the workspace shows the logo given, its own, made by the account by, of the bytes given, bound as it was last written. */
export function workspaceLogo(db: Database, workspaceId: string, logoId: string, by: string, sha256: string) {
  return db.query<{ valid: boolean }>(
    `SELECT w.logo_asset_id=$2 AND a.workspace_id=w.id AND a.scope_kind='workspace'
      AND a.bound_at=w.updated_at AND a.updated_at=w.updated_at AND a.created_by_id=$3
      AND a.storage_metadata->'final'->>'sha256'=$4 AS valid
      FROM workspaces w JOIN file_assets a ON a.id=w.logo_asset_id WHERE w.id=$1`,
    [workspaceId, logoId, by, sha256]
  );
}

/**
 * Whether the project was created with the cover given, of the bytes given: bound, with its first member, his settings and
 * its six states, at the moment of its creation.
 */
export function newProjectCover(db: Database, projectId: string, coverId: string, sha256: string) {
  return db.query<{ valid: boolean }>(
    `SELECT p.cover_image_asset_id=$2 AND a.project_id=p.id AND a.workspace_id=p.workspace_id AND a.scope_kind='project'
      AND a.bound_at=p.created_at AND a.updated_at=p.created_at AND a.storage_metadata->'final'->>'sha256'=$3
      AND (SELECT count(*) FROM project_members m WHERE m.project_id=p.id AND m.created_at=p.created_at)=1
      AND (SELECT count(*) FROM project_user_properties m WHERE m.project_id=p.id AND m.created_at=p.created_at)=1
      AND (SELECT count(*) FROM states s WHERE s.project_id=p.id AND s.created_at=p.created_at)=6 AS valid
      FROM projects p JOIN file_assets a ON a.id=p.cover_image_asset_id WHERE p.id=$1`,
    [projectId, coverId, sha256]
  );
}

/** How many of the files of ids were bound, and last written, at moment. */
export async function filesBoundAt(db: Database, ids: string[], moment: string): Promise<number> {
  const [row] = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM file_assets
      WHERE id = ANY($1::uuid[]) AND bound_at = $2 AND updated_at = $2`,
    [ids, moment]
  );
  return row!.count;
}
