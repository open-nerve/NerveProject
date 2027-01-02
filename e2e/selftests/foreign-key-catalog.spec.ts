import { expect, test as base } from "@playwright/test";

import { keysBelow, workspaceTables, projectTables } from "../fixtures/assert/catalog";
import { createDatabase, openDatabase, templateDatabase, type Database } from "../fixtures/db";
import { inOwnWorld, ownDatabaseName } from "../fixtures/own-world";

// keysBelow, which the purge's stories read the database's foreign keys with, refuses a schema it does not know: each
// test alters a migrated copy of its own, with no nerve on it.

const test = base.extend<{ db: Database }>({
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
  db: ({}, use, info) =>
    inOwnWorld(info, async (own) => {
      const name = ownDatabaseName(info, "catalog");
      await createDatabase(name, templateDatabase);
      own.database(name);
      const db = openDatabase(name);
      own.closes(db.close);
      await use(db);
    }),
});

test("image reference catalog keeps image owners outside the issue ownership graph and retains unknown descendants", async ({
  db,
}) => {
  const keys = await keysBelow(db, "issues");
  expect(keys.filter(({ child }) => ["users", "workspaces", "projects"].includes(child))).toEqual([]);
  expect(keys).toEqual(
    expect.arrayContaining([
      { child: "file_assets", column: "issue_id", parent: "issues", target: "id" },
      { child: "file_assets", column: "comment_id", parent: "issue_comments", target: "id" },
      { child: "comment_reactions", column: "comment_id", parent: "issue_comments", target: "id" },
    ])
  );
  await db.query("CREATE TABLE image_catalog_descendant(id uuid PRIMARY KEY, issue_id uuid REFERENCES issues(id))");
  try {
    expect(await keysBelow(db, "issues")).toContainEqual({
      child: "image_catalog_descendant",
      column: "issue_id",
      parent: "issues",
      target: "id",
    });
  } finally {
    await db.query("DROP TABLE image_catalog_descendant");
  }
});

for (const action of ["CASCADE", "SET NULL", "RESTRICT", "NO ACTION DEFERRABLE"]) {
  test(`image reference catalog rejects unsafe ${action} before excluding any edge`, async ({ db }) => {
    await db.query(`ALTER TABLE users DROP CONSTRAINT users_avatar_asset_fk,
      ADD CONSTRAINT users_avatar_asset_fk FOREIGN KEY(avatar_asset_id) REFERENCES file_assets(id) ON DELETE ${action}`);
    try {
      await expect(keysBelow(db, "issues"), action).rejects.toThrow();
    } finally {
      await db.query(`ALTER TABLE users DROP CONSTRAINT users_avatar_asset_fk,
        ADD CONSTRAINT users_avatar_asset_fk FOREIGN KEY(avatar_asset_id) REFERENCES file_assets(id) ON DELETE NO ACTION`);
    }
  });
}

test("image reference catalog rejects missing, unindexed and unknown references before excluding any edge", async ({
  db,
}) => {
  await db.query("ALTER TABLE users DROP CONSTRAINT users_cover_image_asset_fk");
  try {
    await expect(keysBelow(db, "issues"), "missing required reference").rejects.toThrow();
  } finally {
    await db.query(`ALTER TABLE users ADD CONSTRAINT users_cover_image_asset_fk
      FOREIGN KEY(cover_image_asset_id) REFERENCES file_assets(id) ON DELETE NO ACTION`);
  }
  await db.query("DROP INDEX workspaces_logo_asset_id_idx");
  try {
    await expect(keysBelow(db, "issues"), "missing unconditional index").rejects.toThrow();
  } finally {
    await db.query("CREATE INDEX workspaces_logo_asset_id_idx ON workspaces(logo_asset_id)");
  }
  await db.query(`CREATE TABLE image_catalog_probe(id uuid PRIMARY KEY,
    asset_id uuid CONSTRAINT users_avatar_asset_fk REFERENCES file_assets(id))`);
  try {
    await expect(keysBelow(db, "issues"), "same name on unknown table is not allowed").rejects.toThrow();
  } finally {
    await db.query("DROP TABLE image_catalog_probe");
  }
  expect((await keysBelow(db, "issues")).some(({ child }) => child === "file_assets")).toBe(true);
});

for (const { name, table, column, parent, other } of [
  { name: "link issue", table: "issue_links", column: "issue_id", parent: "issues", other: "created_by_id" },
  {
    name: "comment reaction",
    table: "comment_reactions",
    column: "comment_id",
    parent: "issue_comments",
    other: "actor_id",
  },
  { name: "comment issue", table: "issue_comments", column: "issue_id", parent: "issues", other: "created_by_id" },
])
  test(`issue foreign key catalog: the ${name} key must target its parent's id`, async ({ db }) => {
    await db.query(`ALTER TABLE ${parent} ADD UNIQUE (${other})`);
    await db.query(`ALTER TABLE ${table} DROP CONSTRAINT ${table}_${column}_fkey`);
    await db.query(`ALTER TABLE ${table} ADD FOREIGN KEY (${column}) REFERENCES ${parent} (${other})`);
    await expect(keysBelow(db, "issues")).rejects.toThrow(`the target of ${table}.${column}`);
  });

test("scope catalog retains unknown columns and only accepts the exact lifetime of permission keys and consent records", async ({
  db,
}) => {
  const workspaces = await workspaceTables(db);
  const projects = await projectTables(db);
  expect(workspaces).toContain("workspace_members");
  expect(workspaces).not.toContain("workspace_permission_guards");
  expect(workspaces).not.toContain("oauth_grants");
  for (const table of ["mcp_calls", "mcp_operations"]) {
    expect(workspaces).not.toContain(table);
    for (const action of ["CASCADE", "RESTRICT"]) {
      await db.query(
        `ALTER TABLE ${table} ADD CONSTRAINT unexpected_owner FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE ${action}`
      );
      try {
        await expect(workspaceTables(db)).rejects.toThrow();
      } finally {
        await db.query(`ALTER TABLE ${table} DROP CONSTRAINT unexpected_owner`);
      }
    }
  }
  // A missing or non-cascading edge must not make operation history
  // count as a third owner in the workspace graph.
  await db.query("ALTER TABLE mcp_file_reservations DROP CONSTRAINT mcp_file_reservations_operation_id_fkey");
  await expect(workspaceTables(db)).rejects.toThrow();
  await db.query(
    "ALTER TABLE mcp_file_reservations ADD FOREIGN KEY(operation_id) REFERENCES mcp_operations(id) ON DELETE RESTRICT"
  );
  await expect(workspaceTables(db)).rejects.toThrow();
  await db.query(
    "ALTER TABLE mcp_file_reservations DROP CONSTRAINT mcp_file_reservations_operation_id_fkey, ADD FOREIGN KEY(operation_id) REFERENCES mcp_operations(id) ON DELETE CASCADE"
  );
  expect(await workspaceTables(db)).toEqual(workspaces);
  expect(projects).toContain("project_members");
  expect(projects).not.toContain("oauth_project_limits");

  await db.query("CREATE TABLE catalog_probe(workspace_id uuid, project_id uuid)");
  await expect(workspaceTables(db)).rejects.toThrow();
  await expect(projectTables(db)).rejects.toThrow();
  await db.query("DROP TABLE catalog_probe");
  await db.query(
    "ALTER TABLE workspace_permission_guards DROP CONSTRAINT workspace_permission_guards_workspace_id_fkey, ADD FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE RESTRICT"
  );
  await expect(workspaceTables(db)).rejects.toThrow();
  await db.query("ALTER TABLE oauth_project_limits DROP CONSTRAINT oauth_project_limits_grant_id_fkey");
  await expect(projectTables(db)).rejects.toThrow();
});
