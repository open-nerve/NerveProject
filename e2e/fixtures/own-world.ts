import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

import type { TestInfo } from "@playwright/test";

import { openDatabase } from "./db";
import { privateProject } from "./mcp-privacy";

/** The name of a database of one test's own, for a world of kind: no other test, retry or repetition has it. */
export function ownDatabaseName(info: TestInfo, kind: string): string {
  const hash = createHash("sha256")
    .update(`${info.testId}:${info.repeatEachIndex}:${info.retry}`)
    .digest("hex")
    .slice(0, 12);
  return `e2e_${kind}_w${info.workerIndex}_r${info.retry}_${hash}`;
}

/** What a test's world says of itself as it opens: what is closed at the test's end, and what a failure leaves behind. */
export interface OwnWorld {
  /** Closes with release at the test's end, before what was given earlier. */
  closes(release: () => Promise<void>): void;
  /** The database that a failure dumps. */
  database(name: string): void;
  /** A log that a failure attaches, if it was written; gives its path back. */
  log(file: string): string;
}

/**
 * Runs a fixture's part of a test, its world in it: play opens the world and gives it to the test. Then everything the
 * world opened is closed, the last first; if the test, play or a closing failed, the world's database is dumped to
 * database.sql and attached, with the world's logs. No step keeps another from running, and every error is thrown: the
 * only one as it is, several together.
 */
export async function inOwnWorld(info: TestInfo, play: (own: OwnWorld) => Promise<void>): Promise<void> {
  const releases: (() => Promise<void>)[] = [];
  const logs = new Set<string>();
  let database: string | undefined;
  const errors: unknown[] = [];
  const attempt = async (step: () => Promise<void>) => {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  };
  await attempt(() =>
    play({
      closes: (release) => void releases.unshift(release),
      database: (name) => void (database = name),
      log: (file) => {
        logs.add(file);
        return file;
      },
    })
  );
  for (const release of releases) await attempt(release);
  if (!privateProject(info.project.name) && (errors.length > 0 || info.status !== info.expectedStatus)) {
    const name = database;
    if (name !== undefined)
      await attempt(async () => {
        const file = info.outputPath("database.sql");
        const db = openDatabase(name);
        try {
          await db.dump(file);
        } finally {
          await db.close();
        }
        await info.attach("database", { path: file, contentType: "application/sql" });
      });
    for (const log of logs)
      await attempt(async () => {
        if (existsSync(log)) await info.attach(path.basename(log), { path: log, contentType: "text/plain" });
      });
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, "the test's own world and its cleanup failed");
}
