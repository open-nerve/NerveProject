import { readdirSync } from "node:fs";
import path from "node:path";

import { expect } from "@playwright/test";

import type { Database } from "../db";

// Database assertions of K14 (M8 design §2 K14; M8 P7b spec §2.6, §2.7): an installation that README's steps made on the
// example compose. Its database is read through docker compose exec's psql (fixtures/compose.ts), whose rows come back as
// JSON: the compared columns are cast to text or integer here. The page version and the API version call the same
// function (P6's rule 6).

/** The migration files nerve embeds, in order. */
const migrationFiles = readdirSync(path.resolve(import.meta.dirname, "../../../server/migrations/sql"))
  .filter((file) => file.endsWith(".sql"))
  .toSorted();

/** What the installation was given: its first account, the workspace made on it, and the locale compose set. */
interface Installation {
  email: string;
  slug: string;
  name: string;
  locale: string;
}

/**
 * K14: the installation holds exactly one account, of email, active; the workspace of slug, named name, not deleted,
 * made by that account, whose one member is that account, active, an admin (role 20); a UTF8 database on PostgreSQL 18
 * or later whose collation and character type are locale, libc's; nerve connected to it as its owner, who is no
 * superuser; and every migration applied, the last the latest file of server/migrations/sql.
 */
export async function expectInstalled(
  db: Pick<Database, "query">,
  { email, slug, name, locale }: Installation
): Promise<void> {
  const accounts = await db.query<{ id: string }>("SELECT id::text AS id, email, is_active FROM users");
  expect(accounts, "the installation's accounts").toEqual([{ id: expect.any(String), email, is_active: true }]);
  const account = accounts[0]?.id;

  const workspaces = await db.query<{ id: string }>(
    `SELECT id::text AS id, name, created_by_id::text AS created_by_id, deleted_at::text AS deleted_at
       FROM workspaces WHERE slug = $1`,
    [slug]
  );
  expect(workspaces, `the workspace of slug ${slug}`).toEqual([
    { id: expect.any(String), name, created_by_id: account, deleted_at: null },
  ]);
  expect(
    await db.query(
      `SELECT member_id::text AS member_id, role::int AS role, is_active
         FROM workspace_members WHERE workspace_id = $1 AND deleted_at IS NULL`,
      [workspaces[0]?.id ?? ""]
    ),
    `the members of ${slug}`
  ).toEqual([{ member_id: account, role: 20, is_active: true }]);

  const [database] = await db.query<{ version: number }>(
    `SELECT current_setting('server_encoding') AS encoding, datcollate::text AS datcollate, datctype::text AS datctype,
            datlocprovider::text AS datlocprovider, current_setting('server_version_num')::int AS version
       FROM pg_database WHERE datname = current_database()`
  );
  expect(database, "the database's encoding and locale").toEqual({
    encoding: "UTF8",
    datcollate: locale,
    datctype: locale,
    datlocprovider: "c",
    version: expect.any(Number),
  });
  expect(database?.version, "the PostgreSQL server's version number").toBeGreaterThanOrEqual(180000);

  // nerve's connections are the ones over the network: these queries come through the socket in db's container
  const roles = await db.query(
    `SELECT DISTINCT r.rolname::text AS role, r.rolsuper AS superuser, r.oid = d.datdba AS owner
       FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid JOIN pg_database d ON d.oid = a.datid
      WHERE d.datname = current_database() AND a.client_addr IS NOT NULL`
  );
  expect(roles, "the role nerve is connected to its database as").toEqual([
    { role: "nerve", superuser: false, owner: true },
  ]);

  expect(migrationFiles.length).toBeGreaterThan(0);
  const [latest] = await db.query<{ version: number }>(
    "SELECT max(version_id)::int AS version FROM goose_db_version WHERE is_applied"
  );
  expect(latest?.version, "the latest migration applied").toBe(Number.parseInt(migrationFiles.at(-1) ?? "", 10));
}
