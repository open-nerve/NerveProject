/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { test as base } from "@playwright/test";

import { createApi, type Api } from "./api";
import { password } from "./auth";
import { createDatabase, openDatabase, type Database } from "./db";
import { inOwnWorld, ownDatabaseName } from "./own-world";
import { nerveFixtureTimeoutMs, runNerve, startNerve, type Nerve } from "./server";
import { storyContext } from "./story-context";

/** One generation of the deployment's nerve serve. */
export interface Deployed {
  readonly nerve: Nerve;
  readonly api: Api;
  readonly log: string;
}

/**
 * nerve deployed as README's deployment section says, on an empty database of its own: production, the base
 * configuration's files (local, shipped limits), a signing key made by Node's crypto, an exclusive storage root,
 * `nerve migrate up`, then `nerve users create` for the first account, since production closes sign-up.
 */
export interface Deployment {
  readonly db: Database;
  /** The first account's address; its password is the fixtures' password. */
  readonly email: string;
  /** Every variable the deployment sets; the fixture adds only the database URL and the listening address. */
  readonly variables: Readonly<Record<string, string>>;
  readonly current: Deployed;
  /** Stops nerve and starts it again on the same address, database, key and storage root. */
  restart(): Promise<Deployed>;
}

/** The record nerve serve logs first: its effective configuration, secrets masked. */
export function loggedConfiguration(log: string): Record<string, unknown> {
  for (const line of readFileSync(log, "utf8").split("\n")) {
    if (!line.startsWith("{")) continue;
    const record = JSON.parse(line) as { msg?: string; config?: Record<string, unknown> };
    if (record.msg === "configuration loaded" && record.config) return record.config;
  }
  throw new Error(`no configuration record in ${log}`);
}

export const deploymentTest = base.extend<{ deployment: Deployment }>({
  context: storyContext,
  deployment: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
    ({}, use, info) =>
      inOwnWorld(info, async (own) => {
        const name = ownDatabaseName(info, "demo");
        const url = await createDatabase(name);
        own.database(name);
        const db = openDatabase(name);
        own.closes(db.close);
        const dir = info.outputPath("deployment");
        mkdirSync(dir, { recursive: true });
        const keyFile = path.join(dir, "nerve-jwt.pem");
        writeFileSync(keyFile, generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }), {
          mode: 0o600,
        });
        const variables = {
          NERVE_ENV: "prod",
          NERVE_AUTH__JWT__PRIVATE_KEY_FILE: keyFile,
          NERVE_FILES__LOCAL__ROOT: path.join(dir, "files"),
        };
        const deployed = { deployment: true };
        let started = 0;
        const start = async (address?: string): Promise<Deployed> => {
          const log = own.log(path.join(dir, `nerve-${started++}.log`));
          const env = address ? { ...variables, NERVE_SERVER__ADDR: address } : variables;
          const nerve = await startNerve(url, log, env, deployed);
          return { nerve, api: createApi(nerve.baseURL), log };
        };
        const email = `owner-${name}@example.com`;
        await runNerve(["migrate", "up"], url, "", variables, deployed);
        await runNerve(["users", "create", "--email", email], url, `${password}\n`, variables, deployed);
        let current: Deployed | undefined = await start();
        own.closes(async () => current?.nerve.stop());
        await use({
          db,
          email,
          variables,
          get current() {
            if (!current) throw new Error("the deployment is stopped");
            return current;
          },
          async restart() {
            if (!current) throw new Error("the deployment is stopped");
            const address = new URL(current.nerve.baseURL).host;
            await current.nerve.stop();
            current = undefined;
            current = await start(address);
            return current;
          },
        });
      }),
    // Setup migrates an empty database; failure artifacts may need pg_dump before teardown.
    { timeout: nerveFixtureTimeoutMs + 60_000 },
  ],
});
