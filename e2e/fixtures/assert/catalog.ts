import { expect } from "@playwright/test";

import type { Database } from "../db";
import { imageReferenceOIDs } from "./image-references";

// The tables a deletion writes and the foreign keys under them, read from the database's catalog (M3 design 3.6; M4
// design 3.6), so that a table or a key a later phase adds is read too.

/**
 * The tables under parent: each table whose foreign key names parent. Consent and MCP call records retain historical IDs.
 * Every other table with a column named column must have a physical foreign key. Both lists sort their names under "C":
 * a regclass's text would sort under the database's collation and an information_schema name under "C", two orders
 * that differ (issues, issue_subscribers).
 */
async function tablesUnder(db: Database, parent: string, column: string): Promise<string[]> {
  const tables = await db.query<{ name: string }>(
    `SELECT DISTINCT c.conrelid::regclass::text COLLATE "C" AS name FROM pg_constraint c
      WHERE c.contype = 'f' AND c.confrelid = $1::regclass ORDER BY 1`,
    [parent]
  );
  expect(tables.length, `the tables under ${parent}`).toBeGreaterThan(0);
  const withColumn = await db.query<{ name: string }>(
    `SELECT DISTINCT c.table_name::text COLLATE "C" AS name FROM information_schema.columns c
      WHERE c.table_schema = current_schema() AND c.column_name = $1 ORDER BY 1`,
    [column]
  );
  // A grant belongs to its user. Its limits belong to the grant. Neither
  // historical identifier is an ownership edge after a scope disappears.
  const workspace = parent === "workspaces";
  const history = workspace ? "oauth_grants" : "oauth_project_limits";
  const ownership = await db.query(
    `SELECT a.attname AS child, c.confrelid::regclass::text AS parent, b.attname AS target,
            c.confdeltype AS action, cardinality(c.conkey) AS arity, c.convalidated AS valid
     FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
     JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
     WHERE c.contype='f' AND c.conrelid=$1::regclass`,
    [history]
  );
  expect(ownership).toEqual([
    {
      child: workspace ? "user_id" : "grant_id",
      parent: workspace ? "users" : "oauth_grants",
      target: "id",
      action: "c",
      arity: 1,
      valid: true,
    },
  ]);
  expect(withColumn).toContainEqual({ name: history });
  const historical = new Set([history]);
  if (workspace) {
    // The audit module expires these rows on its own schedule. Verify
    // ownership and the historical identifier before excluding only this table.
    const audit = await db.query(
      `SELECT format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS required,
              EXISTS(SELECT FROM pg_constraint c WHERE c.contype='f'
                     AND (c.conrelid=a.attrelid OR c.confrelid=a.attrelid)) AS linked
       FROM pg_attribute a WHERE a.attrelid='mcp_calls'::regclass AND a.attname='workspace_id'
         AND a.attnum>0 AND NOT a.attisdropped`
    );
    expect(audit).toEqual([{ type: "uuid", required: true, linked: false }]);
    expect(withColumn).toContainEqual({ name: "mcp_calls" });
    historical.add("mcp_calls");

    // A receipt outlives a workspace for duplicate suppression. Its sole
    // parent is the key. Only steps and file reservations cascade with it.
    const operation = await db.query(
      `SELECT format_type(atttypid, atttypmod) AS type, attnotnull AS required
       FROM pg_attribute WHERE attrelid='mcp_operations'::regclass AND attname='workspace_id'
         AND attnum>0 AND NOT attisdropped`
    );
    expect(operation).toEqual([{ type: "uuid", required: true }]);
    const edges = await db.query(
      `SELECT c.conrelid::regclass::text AS source, a.attname AS child, c.confrelid::regclass::text AS parent,
              b.attname AS target, c.confdeltype AS action, cardinality(c.conkey) AS arity, c.convalidated AS valid
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
       JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
       WHERE c.contype='f' AND 'mcp_operations'::regclass IN (c.conrelid,c.confrelid)`
    );
    expect(edges).toHaveLength(3);
    expect(edges).toContainEqual({
      source: "mcp_operations",
      child: "fingerprint",
      parent: "mcp_operation_keys",
      target: "fingerprint",
      action: "a",
      arity: 1,
      valid: true,
    });
    for (const source of ["mcp_operation_steps", "mcp_file_reservations"])
      expect(edges).toContainEqual({
        source,
        child: "operation_id",
        parent: "mcp_operations",
        target: "id",
        action: "c",
        arity: 1,
        valid: true,
      });
    expect(withColumn).toContainEqual({ name: "mcp_operations" });
    historical.add("mcp_operations");
  }
  expect(tables, `the owners under ${parent} with ${column}`).toEqual(
    withColumn.filter(({ name }) => !historical.has(name))
  );
  return tables.map(({ name }) => name);
}

/** The tables under projects, whose rows a project's deletion writes: P4, W3 (expectProjectDeleted). */
export function projectTables(db: Database): Promise<string[]> {
  return tablesUnder(db, "projects", "project_id");
}

/** The tables under workspaces, whose rows a workspace's deletion writes: W2, W3 (expectWorkspaceDeleted), W11. */
export async function workspaceTables(db: Database): Promise<string[]> {
  const tables = await tablesUnder(db, "workspaces", "workspace_id");
  // A composite permission key lives until physical purge. It has no
  // business fields to soft-delete. Verify every column and incoming edge.
  const guards = await db.query(
    `SELECT a.attname AS child, c.confrelid::regclass::text AS parent, b.attname AS target,
            c.confdeltype AS action, cardinality(c.conkey) AS arity, c.convalidated AS valid
     FROM pg_attribute a
     LEFT JOIN pg_constraint c ON c.conrelid=a.attrelid AND c.conkey[1]=a.attnum AND c.contype='f'
     LEFT JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
     WHERE a.attrelid='workspace_permission_guards'::regclass AND a.attnum>0 AND NOT a.attisdropped
     ORDER BY a.attname`
  );
  expect(guards).toEqual([
    { child: "user_id", parent: "users", target: "id", action: "c", arity: 1, valid: true },
    { child: "workspace_id", parent: "workspaces", target: "id", action: "c", arity: 1, valid: true },
  ]);
  return tables.filter((name) => name !== "workspace_permission_guards");
}

/** A single-column foreign key, including its target column used by the id-based traversal. */
interface ForeignKey {
  child: string;
  column: string;
  parent: string;
  target: string;
}

/**
 * The foreign keys below table, the catalog's graph walked down from it: each key that names table, then each that
 * names a table holding one of those, and so on, in the order the walk reaches them, each table walked once (a key of
 * a table to itself, as issues.parent_id, among them). Each is a key of one column, which names its row's parent; a
 * key of more columns or a target other than id fails here, named, for its rows would be found another way.
 */
export async function keysBelow(db: Database, table: string): Promise<ForeignKey[]> {
  const imageReferences = await imageReferenceOIDs(db);
  const all = await db.query<ForeignKey & { oid: string; columns: number; targetColumns: number }>(
    `SELECT c.oid::text AS oid, c.conrelid::regclass::text AS child, a.attname::text AS column, c.confrelid::regclass::text AS parent,
            b.attname::text AS target, cardinality(c.conkey) AS columns, cardinality(c.confkey) AS "targetColumns"
       FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
       JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = c.confkey[1]
      WHERE c.contype = 'f'`
  );
  // tables grows as the loop goes, each table once.
  const tables = [table];
  const keys: ForeignKey[] = [];
  for (let i = 0; i < tables.length; i++) {
    for (const { oid: _oid, columns, targetColumns, ...key } of all.filter(
      (k) => k.parent === tables[i] && !imageReferences.has(k.oid)
    )) {
      expect(columns, `the columns of ${key.child}.${key.column}, a key to ${key.parent}`).toBe(1);
      expect(targetColumns, `the target columns of ${key.child}.${key.column}`).toBe(1);
      expect(key.target, `the target of ${key.child}.${key.column}, a key to ${key.parent}`).toBe("id");
      keys.push(key);
      if (!tables.includes(key.child)) {
        tables.push(key.child);
      }
    }
  }
  if (table === "issues") {
    expect(keys, "the exact comment reaction path below issues").toEqual(
      expect.arrayContaining([
        { child: "comment_reactions", column: "comment_id", parent: "issue_comments", target: "id" },
        { child: "issue_comments", column: "issue_id", parent: "issues", target: "id" },
        { child: "file_assets", column: "issue_id", parent: "issues", target: "id" },
        { child: "file_assets", column: "comment_id", parent: "issue_comments", target: "id" },
      ])
    );
  }
  return keys;
}

/**
 * The explicitly asynchronous issue/asset/planning/notification/navigation owners wait for their committed jobs; unknown
 * tables remain immediate. The saved views are named for the work items they show, but are the navigation module's, as
 * are the favorites and the recent visits, whose names carry no module prefix (M7 P3c spec 2.3, P3d spec 2.3).
 */
export function asynchronousDeletionTable(name: string): boolean {
  return (
    name === "file_assets" ||
    name === "notifications" ||
    name === "issue_views" ||
    name === "user_favorites" ||
    name === "user_recent_visits" ||
    name === "cycles" ||
    name === "modules" ||
    name === "module_members" ||
    name === "module_links" ||
    name === "cycle_user_properties" ||
    name === "module_user_properties" ||
    name === "issues" ||
    name === "draft_issues" ||
    name === "comment_reactions" ||
    name === "cycle_issues" ||
    name === "module_issues" ||
    name === "intake_issues" ||
    name.startsWith("issue_")
  );
}
