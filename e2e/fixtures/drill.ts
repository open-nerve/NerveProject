/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { execFile } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { test as base, expect } from "@playwright/test";

import { createApi, type Api } from "./api";
import { password } from "./auth";
import type { Database } from "./db";
import { postgresLikeCompose, type DrillPostgres } from "./drill-postgres";
import { pickHostPort, withReaperPort } from "./host-port";
import { runNerve, startNerve, type Nerve } from "./server";

// The drill (M8 P7b spec §2.8–§2.11, R5–R10, R13): nerve deployed as README's 安装（单个程序） says, with the two roles of 运维's
// 迁移, on PostgreSQL servers like compose's db (fixtures/drill-postgres.ts). The superuser makes nerve (a login role, no
// superuser) the owner of the database nerve, the group role nerve_runtime and nerve_app in it; nerve migrate up runs
// as nerve, then deploy/runtime-grants.sql as nerve, and nerve serve and nerve's other commands as nerve_app, in
// production, with a signing key made by Node's crypto (0600) and a storage root of the server's own. The program is
// NERVE_RELEASE_PROGRAM, else this checkout's bin/nerve (make build): P8 gives the release's Linux program. A backup
// takes README's 备份与恢复: the roles (pg_dumpall --globals-only), the database (pg_dump -Fc), the storage root with its
// modification times and the key; it first checks that README's single-backup block holds the commands backup and
// restore run, in order. A restore brings them to a new server, a day older. Each drill writes its evidence, <file>.json,
// to the directory NERVE_DRILL_EVIDENCE names, and attaches it. Keys, storage roots and backups live in a new directory
// under os.tmpdir(), removed at the end; the containers go with their volumes.

const root = path.resolve(import.meta.dirname, "../..");
const grantsFile = path.join(root, "deploy/runtime-grants.sql");
const readmeFile = path.join(root, "README.md");
/** README's login roles: the owner of the database nerve, who migrates, and the runtime group's, who serves. */
type Role = "nerve" | "nerve_app";
/** auth.session_cleanup_interval of every drill's nerve: short, so that River's periodic jobs show within seconds. */
const sessionCleanupInterval = "2s";
/** How much older a restore makes each stored object: a day and an hour, restored the day after the backup (R7). */
const agedBy = 25 * 60 * 60 * 1000;

/** The commands backup and restore run, each as README's single-backup block must hold it, in the block's order. */
const backupCommands = [
  ["pg_dumpall --globals-only", /\bpg_dumpall --globals-only\b/],
  ["pg_dump -Fc", /\bpg_dump -Fc\b/],
  ["CREATE DATABASE nerve OWNER nerve", /\bCREATE DATABASE nerve OWNER nerve\b/],
  ["pg_restore --exit-on-error", /\bpg_restore --exit-on-error\b/],
  ["nerve migrate up", /\bnerve migrate up\b/],
  ["runtime-grants.sql", /\bruntime-grants\.sql\b/],
] as const;

/**
 * Throws unless the code lines of README's single-backup block (between <!-- single-backup:begin --> and
 * <!-- single-backup:end -->, in code fences, comments left out) hold each of backupCommands, in order by its first
 * occurrence (as fixtures/compose.ts reads the install block), naming each missing or out of order (M8 P7b spec §2.9).
 */
function expectBackupInReadme(): void {
  const lines = readFileSync(readmeFile, "utf8").split("\n");
  const marker = (side: string) => lines.findIndex((line) => line.trim() === `<!-- single-backup:${side} -->`);
  const [begin, end] = [marker("begin"), marker("end")];
  if (begin < 0 || end < begin) throw new Error("README.md has no single-backup block");
  const code: { n: number; text: string }[] = [];
  let fenced = false;
  for (let n = begin + 1; n < end; n++) {
    const text = lines[n]?.trim() ?? "";
    if (text.startsWith("```")) fenced = !fenced;
    else if (fenced && !text.startsWith("#")) code.push({ n: n + 1, text });
  }
  const problems: string[] = [];
  let before: { shown: string; n: number; column: number } | undefined;
  for (const [shown, re] of backupCommands) {
    const line = code.find(({ text }) => re.test(text));
    if (!line) {
      problems.push(`no ${shown}`);
      continue;
    }
    const at = { shown, n: line.n, column: line.text.search(re) };
    if (before && (at.n < before.n || (at.n === before.n && at.column < before.column))) {
      problems.push(`${shown} (README.md:${at.n}) comes before ${before.shown} (README.md:${before.n})`);
    }
    before = at;
  }
  if (problems.length > 0) {
    throw new Error(`README.md's single-backup block, whose commands the drill runs in order: ${problems.join("; ")}`);
  }
}

/**
 * Puts each object's stored time under the storage root storage back by agedBy. The local store's cleanup takes an
 * object's age from the stored_at its meta.json records (server/internal/modules/asset/adapter/local/object.go), not
 * from the file system's modification times, which a backup keeps all the same.
 */
function ageObjects(storage: string): void {
  const objects = path.join(storage, "objects");
  for (const key of existsSync(objects) ? readdirSync(objects) : []) {
    const file = path.join(objects, key, "meta.json");
    const meta = JSON.parse(readFileSync(file, "utf8")) as { stored_at: string };
    meta.stored_at = new Date(Date.parse(meta.stored_at) - agedBy).toISOString();
    writeFileSync(file, JSON.stringify(meta));
  }
}

/** A nerve serve of the drill. */
interface Served {
  readonly nerve: Nerve;
  readonly api: Api;
  /** nerve's output. */
  readonly log: string;
}

/** A PostgreSQL server of the drill with README's roles and database, and the key and storage root its nerve reads. */
interface DrillServer {
  readonly postgres: DrillPostgres;
  /** The database nerve as the superuser. */
  readonly db: Database;
  /** The first account's address (nerve users create; a restore brings it back); its password is the fixtures'. */
  readonly email: string;
  /** The signing key and the storage root: what README's /etc/nerve/nerve.env names besides the database. */
  readonly key: string;
  readonly files: string;
  /** Runs nerve <args> with the server's configuration as role (nerve_app unless given), input on its stdin. */
  command(args: string[], options?: { as?: Role; input?: string }): Promise<{ stdout: string; stderr: string }>;
  /** Starts nerve serve as nerve_app with the server's configuration and env, and waits until /readyz answers 200. */
  serve(env?: Record<string, string>): Promise<Served>;
}

/** A backup (README 备份与恢复), in a directory of its own. */
interface Backup {
  readonly globals: string;
  readonly dump: string;
  readonly files: string;
  readonly key: string;
  /** The server's first account and its superuser's password, which restoring its roles brings to the new server. */
  readonly email: string;
  readonly superuserPassword: string;
}

interface Drill {
  /** Adds entries to the drill's evidence. */
  record(entries: Record<string, unknown>): void;
  /** Runs body as a test step, recording in the evidence when it started, how long it took and how it ended. */
  step<T>(title: string, body: () => Promise<T>): Promise<T>;
  /** A new server like compose's: README's roles and database, migrated, granted, with a first account. */
  install(tag: string): Promise<DrillServer>;
  /**
   * Backs server up, once README's single-backup block holds its and restore's commands: the database (its roles, then
   * pg_dump -Fc) and the files (its storage root, then its key), the database first unless order says otherwise, with
   * between run between the two.
   */
  backup(
    server: DrillServer,
    options?: { order?: "database first" | "files first"; between?: () => Promise<void> }
  ): Promise<Backup>;
  /**
   * Restores backup to a new server (tag): its roles, the database nerve made by the superuser for nerve, pg_restore,
   * nerve migrate up, migrate status, the grants; the storage root copied with its modification times, each object's
   * stored time put back by agedBy; the backup's key, or a new one.
   */
  restore(backup: Backup, tag: string, options?: { newKey?: boolean }): Promise<DrillServer>;
}

/** A new Ed25519 signing key (PKCS#8 PEM, openssl genpkey's format) at file, mode 0600. */
function newKey(file: string): void {
  writeFileSync(file, generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }), {
    mode: 0o600,
  });
}

/** The program's path, sha256, and the version and commit nerve version prints. */
async function programOf(file: string): Promise<{ path: string; sha256: string; version?: string; commit?: string }> {
  let bytes: Buffer;
  try {
    bytes = readFileSync(file);
  } catch (error) {
    throw new Error(`no nerve program at ${file}: make build, or give NERVE_RELEASE_PROGRAM`, { cause: error });
  }
  const { stdout } = await promisify(execFile)(file, ["version"], { timeout: 10_000 });
  const [, version, commit] = stdout.match(/^nerve (\S+) commit=(\S+)/) ?? [];
  return { path: file, sha256: createHash("sha256").update(bytes).digest("hex"), version, commit };
}

export const drillTest = base.extend<{ drill: Drill }>({
  drill: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
    async ({}, use, info) => {
      const evidenceDir = process.env.NERVE_DRILL_EVIDENCE;
      if (!evidenceDir) {
        throw new Error(
          "NERVE_DRILL_EVIDENCE is not set: the directory the drill writes its evidence to (M8 P7b spec §2.8)"
        );
      }
      const program = process.env.NERVE_RELEASE_PROGRAM || path.join(root, "bin/nerve");
      const evidence: Record<string, unknown> = {
        drill: path.basename(info.file, ".spec.ts"),
        title: info.title,
        started: new Date().toISOString(),
        program: await programOf(program),
      };
      const steps: { title: string; started: string; seconds: number; ended: string }[] = [];
      // Before the first container: testcontainers creates the reaper with it, on this port (fixtures/host-port.ts).
      await withReaperPort(process.env, pickHostPort);
      const dir = mkdtempSync(path.join(tmpdir(), "nerve-p7b-drill-"));
      const passwords: Record<Role, string> = { nerve: randomHex(), nerve_app: randomHex() };
      const servers: DrillPostgres[] = [];
      const served: Served[] = [];
      const logs: string[] = [];
      const record = (entries: Record<string, unknown>) => Object.assign(evidence, entries);

      const started = async (tag: string) => {
        const postgres = await postgresLikeCompose(tag);
        servers.push(postgres);
        record({ [`server ${tag}`]: { container: postgres.name, image: postgres.compose.image } });
        return postgres;
      };
      const grant = (postgres: DrillPostgres) => postgres.psql("nerve", readFileSync(grantsFile, "utf8"));
      const serverOn = (postgres: DrillPostgres, key: string, files: string, email: string): DrillServer => {
        const configuration = {
          NERVE_ENV: "prod",
          NERVE_AUTH__JWT__PRIVATE_KEY_FILE: key,
          NERVE_FILES__LOCAL__ROOT: files,
          // the drills' webhook receivers listen on this machine's loopback (prod may allow it, M8 design §15 F)
          NERVE_WEBHOOK__ALLOW_CIDRS: "127.0.0.1/32",
          NERVE_AUTH__SESSION_CLEANUP_INTERVAL: sessionCleanupInterval,
        };
        const options = { deployment: true, program };
        return {
          postgres,
          db: postgres.database(),
          email,
          key,
          files,
          command: (args, { as = "nerve_app", input = "" } = {}) =>
            runNerve(args, postgres.url(as, passwords[as]), input, configuration, options),
          async serve(env = {}) {
            const log = info.outputPath(`nerve-${logs.length + 1}-${postgres.name}.log`);
            logs.push(log);
            const url = postgres.url("nerve_app", passwords.nerve_app);
            const nerve = await startNerve(url, log, { ...configuration, ...env }, options);
            const one = { nerve, api: createApi(nerve.baseURL), log };
            served.push(one);
            return one;
          },
        };
      };

      const drill: Drill = {
        record,
        async step(title, body) {
          const at = new Date();
          const errors = info.errors.length;
          let ended = "failed";
          try {
            const result = await base.step(title, body);
            // a soft assertion that failed in the step adds to the test's errors and lets it go on
            if (info.errors.length === errors) ended = "passed";
            return result;
          } finally {
            steps.push({ title, started: at.toISOString(), seconds: (Date.now() - at.getTime()) / 1000, ended });
          }
        },
        async install(tag) {
          const postgres = await started(tag);
          // README 安装（单个程序）: the roles and the database, as the superuser
          const roles = [
            `CREATE ROLE nerve LOGIN PASSWORD '${passwords.nerve}';`,
            "CREATE DATABASE nerve OWNER nerve;",
            "CREATE ROLE nerve_runtime NOLOGIN;",
            `CREATE ROLE nerve_app LOGIN PASSWORD '${passwords.nerve_app}' IN ROLE nerve_runtime;`,
          ];
          await postgres.psql("postgres", roles.join("\n"), { database: "postgres" });
          const key = path.join(dir, `${postgres.name}.pem`);
          newKey(key);
          const server = serverOn(postgres, key, path.join(dir, `${postgres.name}-files`), `owner-${tag}@example.com`);
          await server.command(["migrate", "up"], { as: "nerve" });
          await grant(postgres);
          await server.command(["users", "create", "--email", server.email], { input: `${password}\n` });
          return server;
        },
        async backup(server, { order = "database first", between = async () => undefined } = {}) {
          expectBackupInReadme();
          const into = mkdtempSync(path.join(dir, "backup-"));
          const backup: Backup = {
            globals: path.join(into, "globals.sql"),
            dump: path.join(into, "nerve.dump"),
            files: path.join(into, "files"),
            key: path.join(into, "nerve-jwt.pem"),
            email: server.email,
            superuserPassword: server.postgres.superuserPassword,
          };
          const database = async () => {
            await server.postgres.pgDumpall(backup.globals);
            await server.postgres.pgDump(backup.dump);
          };
          const files = async () => {
            cpSync(server.files, backup.files, { recursive: true, preserveTimestamps: true });
            copyFileSync(server.key, backup.key);
            chmodSync(backup.key, 0o600);
          };
          const [first, second] = order === "files first" ? [files, database] : [database, files];
          await first();
          await between();
          await second();
          return backup;
        },
        async restore(backup, tag, { newKey: another = false } = {}) {
          const postgres = await started(tag);
          // The roles, as the superuser, without ON_ERROR_STOP: pg_dumpall's CREATE ROLE postgres fails on a new
          // server, the one error README lets pass; its ALTER ROLE postgres then gives the superuser the old server's
          // password.
          const globals = readFileSync(backup.globals, "utf8");
          const { stderr } = await postgres.psql("postgres", globals, { database: "postgres", onErrorStop: false });
          const errors = stderr.split("\n").flatMap((line) => line.match(/ERROR:\s+(.*)$/)?.[1] ?? []);
          expect(errors, "the errors of restoring the roles (README: only this one)").toEqual([
            'role "postgres" already exists',
          ]);
          postgres.superuserPassword = backup.superuserPassword;
          await postgres.psql("postgres", "CREATE DATABASE nerve OWNER nerve;", { database: "postgres" });
          await postgres.pgRestore(backup.dump);
          const key = path.join(dir, `${postgres.name}.pem`);
          if (another) {
            newKey(key);
          } else {
            copyFileSync(backup.key, key);
            chmodSync(key, 0o600);
          }
          const files = path.join(dir, `${postgres.name}-files`);
          cpSync(backup.files, files, { recursive: true, preserveTimestamps: true });
          ageObjects(files);
          const server = serverOn(postgres, key, files, backup.email);
          // nerve migrate up on the restored database does nothing, and migrate status has every migration applied
          const up = await server.command(["migrate", "up"], { as: "nerve" });
          const status = await server.command(["migrate", "status"], { as: "nerve" });
          await grant(postgres);
          const pending = status.stdout.split("\n").filter((line) => /\spending\s/.test(line));
          record({ [`restore ${tag}`]: { migrateUp: up.stdout.trim(), pending: pending.length } });
          expect([up.stdout.trim(), pending], "migrate up and migrate status on the restored database").toEqual([
            "no pending migrations",
            [],
          ]);
          return server;
        },
      };

      const errors: unknown[] = [];
      try {
        await use(drill);
      } catch (error) {
        errors.push(error);
      } finally {
        const kept = (error: unknown) => errors.push(error);
        const running = served.filter(({ nerve }) => nerve.exitCode === null);
        await Promise.all(running.map(({ nerve }) => nerve.stop().catch(kept)));
        await Promise.all(servers.map((postgres) => postgres.remove().catch(kept)));
        try {
          rmSync(dir, { recursive: true, force: true });
        } catch (error) {
          kept(error);
        }
        for (const log of logs) {
          // eslint-disable-next-line no-await-in-loop -- the report lists the logs in the order they were written.
          if (existsSync(log)) await info.attach(path.basename(log), { path: log, contentType: "text/plain" });
        }
        try {
          mkdirSync(evidenceDir, { recursive: true });
          const file = path.join(evidenceDir, `${evidence.drill}.json`);
          const ended = { ended: new Date().toISOString(), status: info.status, errors: errors.map(String) };
          writeFileSync(file, `${JSON.stringify({ ...evidence, steps, ...ended }, null, 2)}\n`);
          await info.attach(path.basename(file), { path: file, contentType: "application/json" });
        } catch (error) {
          kept(error);
        }
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, "drill fixture and its cleanup failed");
    },
    // the fixture's own time, apart from the test's: nerve stops (up to 30 s each) and the containers go
    { timeout: 120_000 },
  ],
});

function randomHex(): string {
  return randomBytes(12).toString("hex");
}
