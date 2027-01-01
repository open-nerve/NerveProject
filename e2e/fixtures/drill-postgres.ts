/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Client, type QueryResultRow } from "pg";

import type { Database } from "./db";
import { onHostPort } from "./host-port";
import { runLabel } from "./run";

// The drill's PostgreSQL (M8 P7b spec §2.8, R6): a container of deploy/compose.yaml's db image (its one image line,
// pinned by digest, as deploy/smoke.sh reads it) initialized with compose's POSTGRES_INITDB_ARGS: the server the
// example deployment runs (PostgreSQL 18.7, C.UTF-8), not the stories' postgres:18.6. Its superuser is postgres, with a
// password of its own; README's roles and database are the drill's (fixtures/drill.ts). The container is named
// nerve-p7b-drill-<random>-<tag> and published on a host port of fixtures/host-port.ts's band. The image declares a
// VOLUME, so the container always goes with its volume (docker rm -f -v), and testcontainers' own stop, which removes
// the container, is never what stops the database: stop and start are docker stop and docker start (re-122 o4).

const composeFile = path.resolve(import.meta.dirname, "../../deploy/compose.yaml");
const commandTimeoutMs = 120_000;
const readyTimeoutMs = 60_000;
const pollIntervalMs = 250;

/** compose's db service as the drill takes it. */
interface ComposeDatabase {
  /** Its image, pinned by digest. */
  readonly image: string;
  /** Its POSTGRES_INITDB_ARGS, and the encoding and the locale they give. */
  readonly initdbArgs: string;
  readonly encoding: string;
  readonly locale: string;
}

/** services.db of compose: its one image line, which pins a digest, and its one POSTGRES_INITDB_ARGS. */
function composeDatabase(): ComposeDatabase {
  const lines = readFileSync(composeFile, "utf8").split("\n");
  const start = lines.indexOf("  db:");
  if (start < 0) throw new Error(`${composeFile} has no services.db`);
  const end = lines.findIndex((line, n) => n > start && /^ {0,2}[^\s#]/.test(line));
  const block = lines.slice(start + 1, end < 0 ? undefined : end);
  const one = (re: RegExp, what: string): string => {
    const found = block.flatMap((line) => line.match(re)?.[1] ?? []);
    const [value] = found;
    if (found.length !== 1 || !value)
      throw new Error(`${composeFile}: services.db has ${found.length} ${what}, not one`);
    return value;
  };
  const image = one(/^ {4}image: (\S+@sha256:[0-9a-f]{64})$/, "image lines pinned by digest");
  const initdbArgs = one(/^ {6}POSTGRES_INITDB_ARGS: (.+)$/, "POSTGRES_INITDB_ARGS");
  const option = (name: string) => {
    const value = initdbArgs.match(new RegExp(`--${name}=(\\S+)`))?.[1];
    if (!value) throw new Error(`${composeFile}: POSTGRES_INITDB_ARGS sets no --${name}=`);
    return value;
  };
  return { image, initdbArgs, encoding: option("encoding"), locale: option("locale") };
}

/** Runs docker with args and input on its standard input; rejects naming the command and its output's end. */
async function docker(args: string[], input?: string | Buffer): Promise<{ stdout: string; stderr: string }> {
  const child = promisify(execFile)("docker", args, {
    timeout: commandTimeoutMs,
    killSignal: "SIGKILL",
    maxBuffer: 1 << 28,
  });
  child.child.stdin?.end(input);
  try {
    return await child;
  } catch (error) {
    const { code, stdout = "", stderr = "" } = error as { code?: unknown; stdout?: string; stderr?: string };
    const end = `${stdout}${stderr}`.trim().split("\n").slice(-20).join("\n");
    throw new Error(`docker ${args.join(" ")} exited ${String(code)}:\n${end}`, { cause: error });
  }
}

/** The words of a command's output: ids, names. */
const words = (out: { stdout: string }) => out.stdout.split(/\s+/).filter(Boolean);

/** A PostgreSqlContainer that keeps the id of the container it creates: Docker creates it before refusing its port. */
class TrackedContainer extends PostgreSqlContainer {
  created: string | undefined;

  protected override async containerCreated(id: string): Promise<void> {
    this.created = id;
  }

  loopback(port: number) {
    this.withExposedPorts({ container: 5432, host: port });
    this.hostConfig.PortBindings = { "5432/tcp": [{ HostIp: "127.0.0.1", HostPort: String(port) }] };
    return this;
  }
}

/** Starts the container on host port port; one that fails to start (a refused port among the reasons) is removed. */
async function startOn(
  port: number,
  name: string,
  compose: ComposeDatabase,
  password: string
): Promise<StartedPostgreSqlContainer> {
  const container = new TrackedContainer(compose.image)
    .withName(name)
    .withDatabase("postgres")
    .withUsername("postgres")
    .withPassword(password)
    .withEnvironment({ POSTGRES_INITDB_ARGS: compose.initdbArgs })
    .withLabels(runLabel())
    .loopback(port);
  try {
    return await container.start();
  } catch (error) {
    if (!container.created) throw error;
    const removal = await docker(["rm", "-f", "-v", container.created]).then(
      () => undefined,
      (reason: unknown) => ({ reason })
    );
    if (removal) {
      // oxlint-disable-next-line preserve-caught-error -- the caught error is the first of the aggregated errors.
      throw new AggregateError([error, removal.reason], `${name} did not start and its removal failed`);
    }
    throw error;
  }
}

/** Waits until the server in container name accepts connections over TCP, or fails at deadline. */
async function accepting(name: string, deadline: number): Promise<void> {
  const ready = await docker(["exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "postgres"]).then(
    () => true,
    () => false
  );
  if (ready) return;
  if (Date.now() > deadline) throw new Error(`${name} did not accept connections within ${readyTimeoutMs} ms`);
  await sleep(pollIntervalMs);
  return accepting(name, deadline);
}

/** One PostgreSQL server of a drill, in its container. */
export interface DrillPostgres {
  /** The container's name, nerve-p7b-drill-<random>-<tag>. */
  readonly name: string;
  /** compose's db service, which the container follows: its image, encoding and locale. */
  readonly compose: ComposeDatabase;
  /** The superuser's password: its own, until restoring another server's roles gives it that server's (README). */
  superuserPassword: string;
  /** The URL of database (nerve by default) as role with password, on the container's host port. */
  url(role: string, password: string, database?: string): string;
  /**
   * Runs sql, statements or a file's text, with psql in the container as role over its socket (no password asked),
   * stopping at the first error unless onErrorStop is false; resolves with psql's output.
   */
  psql(
    role: string,
    sql: string,
    options?: { database?: string; onErrorStop?: boolean }
  ): Promise<{ stdout: string; stderr: string }>;
  /** Writes the server's roles to file: pg_dumpall --globals-only, as the superuser. */
  pgDumpall(file: string): Promise<void>;
  /** Writes the database nerve to file: pg_dump -Fc as its owner, nerve, in the container, then docker cp. */
  pgDump(file: string): Promise<void>;
  /** Restores file, a pg_dump -Fc, into the database nerve as its owner: pg_restore --exit-on-error. */
  pgRestore(file: string): Promise<void>;
  /** The database nerve as the superuser, as EF/db.ts's stories read theirs (deliveryLogsOf, webhookRowOf…). */
  database(): Database;
  /** docker stop: the database goes away, the container and its data stay. */
  stop(): Promise<void>;
  /** docker start of the same container, on the same host port, then waits until it accepts connections. */
  start(): Promise<void>;
  /** Removes the container with its volume, and fails unless both are gone. */
  remove(): Promise<void>;
}

/** Starts a PostgreSQL server as compose's db runs it; tag ends its container's name. */
export async function postgresLikeCompose(tag: string): Promise<DrillPostgres> {
  const compose = composeDatabase();
  const name = `nerve-p7b-drill-${randomBytes(4).toString("hex")}-${tag}`;
  const container = await onHostPort((port) => startOn(port, name, compose, randomBytes(12).toString("hex")));
  const port = container.getPort();
  let removed = false;
  const postgres: DrillPostgres = {
    name,
    compose,
    superuserPassword: container.getPassword(),
    url(role, password, database = "nerve") {
      return `postgres://${role}:${password}@127.0.0.1:${port}/${database}?sslmode=disable`;
    },
    psql(role, sql, { database = "nerve", onErrorStop = true } = {}) {
      const stop = onErrorStop ? ["-v", "ON_ERROR_STOP=1"] : [];
      return docker(["exec", "-i", name, "psql", "-X", "-q", "-U", role, "-d", database, ...stop, "-f", "-"], sql);
    },
    async pgDumpall(file) {
      writeFileSync(file, (await docker(["exec", name, "pg_dumpall", "-U", "postgres", "--globals-only"])).stdout);
    },
    async pgDump(file) {
      await docker(["exec", name, "pg_dump", "-U", "nerve", "-Fc", "-f", "/tmp/nerve.dump", "nerve"]);
      await docker(["cp", `${name}:/tmp/nerve.dump`, file]);
    },
    async pgRestore(file) {
      await docker(["cp", file, `${name}:/tmp/nerve.dump`]);
      await docker(["exec", name, "pg_restore", "-U", "nerve", "-d", "nerve", "--exit-on-error", "/tmp/nerve.dump"]);
    },
    database() {
      const superuser = () => postgres.url("postgres", postgres.superuserPassword);
      return {
        name: "nerve",
        get url() {
          return superuser();
        },
        async query<Row extends QueryResultRow>(sql: string, params?: unknown[]): Promise<Row[]> {
          // A connection a query: the database may have stopped and started since the last one.
          const client = new Client({
            connectionString: superuser(),
            connectionTimeoutMillis: 10_000,
            query_timeout: 30_000,
          });
          await client.connect();
          try {
            return (await client.query<Row>(sql, params)).rows;
          } finally {
            await client.end();
          }
        },
        async dump(file) {
          writeFileSync(
            file,
            (await docker(["exec", name, "pg_dump", "-U", "postgres", "--no-owner", "nerve"])).stdout
          );
        },
        close: async () => undefined,
      };
    },
    async stop() {
      await docker(["stop", name]);
    },
    async start() {
      await docker(["start", name]);
      // over TCP in the container, as compose's healthcheck: the socket alone answers before the server is up
      await accepting(name, Date.now() + readyTimeoutMs);
    },
    async remove() {
      if (removed) return;
      const mounts = await docker(["inspect", "-f", "{{range .Mounts}}{{.Name}} {{end}}", container.getId()]);
      await docker(["rm", "-f", "-v", container.getId()]);
      removed = true;
      const left = words(await docker(["ps", "-aq", "--filter", `name=^${name}$`]));
      for (const volume of words(mounts)) {
        // one volume at a time: the container has one.
        left.push(...words(await docker(["volume", "ls", "-q", "--filter", `name=${volume}`])));
      }
      if (left.length) throw new Error(`docker rm -f -v ${name} left ${left.join(", ")}`);
    },
  };
  return postgres;
}
