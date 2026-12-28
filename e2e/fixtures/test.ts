import path from "node:path";

import { expect, test as base, type Page } from "@playwright/test";

import { createApi, type Api } from "./api";
import { createClockWorld, type ClockWorld } from "./clock";
import { signInContext, type AuthTokens } from "./auth";
import { createDatabase, openDatabase, templateDatabase, type Database } from "./db";
import { holdClicks } from "./held-clicks";
import { inOwnWorld, ownDatabaseName } from "./own-world";
import { repeatedIdsMessage, watchForRepeatedIds } from "./repeated-ids";
import { nerveFixtureTimeoutMs, startNerve, type Nerve } from "./server";
import { startWebhookReceiver, type WebhookReceiver } from "./webhook";

export { expect };

interface WorkerFixtures {
  /** The worker's own database, a copy of the migrated template, with a pool for the assertions. */
  db: Database;
  /** The worker's own nerve serve, on that database. */
  nerve: Nerve;
}

interface TestFixtures {
  /** The typed API client for the worker's nerve. */
  api: Api;
  /**
   * Starts another nerve on the worker's database, with extra variables such
   * as NERVE_AUTH__SIGNUP_ENABLED=false; it stops when the test ends. Each
   * start adds the nerve fixture's budget to the test's timeout, so the
   * fixture's own timeouts fire first.
   */
  nerveWith: (env: Record<string, string>) => Promise<Nerve>;
  /**
   * Signs the test's browser context in with tokens, at the worker's nerve or at baseURL (M2 design 9.5),
   * and returns the test's page, which has loaded nothing yet: its first page refreshes the session.
   */
  signedInPage: (tokens: AuthTokens, baseURL?: string) => Promise<Page>;
  /** When the test fails, a pg_dump of the worker's database joins its trace, screenshot and nerve log. */
  databaseSnapshot: void;
  /** A webhook receiver of the test's own on 127.0.0.1 (startWebhookReceiver), closed when the test ends. */
  webhookReceiver: WebhookReceiver;
}

/** Stories import test from here: every worker runs its own nerve on its own database. */
export const test = base.extend<TestFixtures, WorkerFixtures>({
  db: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
    async ({}, use, workerInfo) => {
      const name = `e2e_w${workerInfo.workerIndex}`;
      await createDatabase(name, templateDatabase);
      const db = openDatabase(name);
      await use(db);
      await db.close();
    },
    { scope: "worker" },
  ],
  nerve: [
    async ({ db }, use, workerInfo) => {
      const logFile = path.join(workerInfo.project.outputDir, `nerve-w${workerInfo.workerIndex}.log`);
      const nerve = await startNerve(db.url, logFile);
      await use(nerve);
      await nerve.stop();
    },
    // A worker fixture's default budget (the stories' own, shared by setup and
    // teardown) is no longer than the fixture's own timeouts; give it room to
    // let those fire and report first.
    { scope: "worker", timeout: nerveFixtureTimeoutMs },
  ],
  context: async ({ context }, use) => {
    holdClicks(context);
    const repeatedIds = await watchForRepeatedIds(context);
    await use(context);
    expect(await repeatedIds(), repeatedIdsMessage).toEqual([]);
  },
  // page and request resolve relative URLs against the worker's nerve.
  baseURL: async ({ nerve }, use) => {
    await use(nerve.baseURL);
  },
  api: async ({ nerve }, use) => {
    await use(createApi(nerve.baseURL));
  },
  nerveWith: async ({ db }, use, testInfo) => {
    const started: Nerve[] = [];
    await use(async (env) => {
      testInfo.setTimeout(testInfo.timeout + nerveFixtureTimeoutMs);
      const nerve = await startNerve(db.url, testInfo.outputPath(`nerve-${started.length + 1}.log`), env);
      started.push(nerve);
      return nerve;
    });
    await Promise.all(started.map((nerve) => nerve.stop()));
  },
  signedInPage: async ({ page, nerve }, use) => {
    await use(async (tokens, baseURL = nerve.baseURL) => {
      await signInContext(page.context(), baseURL, tokens);
      return page;
    });
  },
  databaseSnapshot: [
    ({ db }, use, info) =>
      inOwnWorld(info, async (own) => {
        own.database(db.name);
        await use();
      }),
    { auto: true },
  ],
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
  webhookReceiver: async ({}, use) => {
    const receiver = await startWebhookReceiver();
    await use(receiver);
    await receiver.close();
  },
});

/** Clock stories own their database, process generations and failure artifacts. */
export const clockTest = base.extend<{ clockEnv: Record<string, string>; clockWorld: ClockWorld }>({
  clockEnv: [{}, { option: true }],
  clockWorld: [
    ({ clockEnv }, use, info) =>
      inOwnWorld(info, async (own) => {
        const databaseName = ownDatabaseName(info, "clock");
        own.database(databaseName);
        const world = await createClockWorld({
          databaseName,
          env: clockEnv,
          logFile: (generation) => own.log(info.outputPath(`clock-${generation}.log`)),
        });
        own.closes(world.close);
        await use(world);
      }),
    // Setup may wait for readiness; failure artifacts may need pg_dump before teardown.
    { timeout: nerveFixtureTimeoutMs + 110_000 },
  ],
});
