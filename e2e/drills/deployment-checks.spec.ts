/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

import { expect } from "@playwright/test";

import { answer, createProject, createWorkspace } from "../fixtures/api";
import { completedJobsAfter } from "../fixtures/assert/backup";
import { bearer, login } from "../fixtures/auth";
import { drillTest as test } from "../fixtures/drill";
import { createIssue, searchIssues } from "../fixtures/issues";

// The deployment checks (M8 P7b spec §2.8; M8 design §8.4): what M2's handoff §3 (M2-3) and M4's M8-03 (M4-03) ask of a
// deployment, on compose's PostgreSQL (18.7 by digest, C.UTF-8) with README's two roles and nerve serving as the
// runtime role. M2-3: /readyz, River's jobs and its daily reindex on deploy/runtime-grants.sql alone; River's periodic
// jobs back after the database was down under a running nerve past River's leader lease; and, the path M2 left to
// reading River's code (M2/P3b spec appendix A E1; the whole-branch review's I2), River started once the database that
// was down when nerve started comes up, through the jobs runner's retries of River's Start
// (server/internal/platform/jobs/jobs.go). M4-03: compose's locale, the folding of label names in it, and the search of
// Chinese and English words. The connection parameters' half is server/internal/platform/postgres/pool_test.go's (spec
// §2.3); the evidence keeps the server's own defaults. It runs through playwright.release-drill.config.ts only (spec
// R13).

const cleanupKind = "identity.cleanup_expired_sessions";
/**
 * How long the database stays down under a running nerve: past River's leader lease (15 s, its elect interval 5 s and
 * 10 s more, River v0.47.0), so that the leader steps down and River elects one anew once the database is back.
 */
const outage = 20_000;
/** What the jobs runner logs each time River's Start fails (server/internal/platform/jobs/jobs.go). */
const retrying = "jobs did not start; trying again";
/** nerve's log records (JSON lines), in order; a line still being written is left out. */
const recordsOf = (log: string) =>
  readFileSync(log, "utf8")
    .split("\n")
    .slice(0, -1)
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as Record<string, unknown> & { time: string; level: string; msg: string });
const messagesOf = (log: string) => recordsOf(log).map(({ msg }) => msg);
const readyz = (baseURL: string) =>
  fetch(`${baseURL}/readyz`, { signal: AbortSignal.timeout(5_000) }).then(
    (res) => res.status,
    () => 0 // no answer
  );

// On compose's PostgreSQL with README's two roles, nerve serves as the runtime role, River's periodic jobs come back
// after the database was down past River's lease, labels fold and search finds Chinese and English words in compose's
// locale, and River starts once the database nerve started without comes up.
test("deployment checks (drill): nerve on compose's PostgreSQL with README's two roles", async ({ drill }) => {
  const server = await drill.install("checks");
  const { db, postgres } = server;
  const completed = async () =>
    (
      await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM river_job WHERE kind = $1 AND state = 'completed'",
        [cleanupKind]
      )
    )[0]?.n ?? 0;

  // M2-3: nerve_app has exactly runtime-grants.sql's privileges; startNerve waits until /readyz answers 200
  const { nerve, api, log } = await drill.step("the runtime role: /readyz, River's jobs, its reindex", async () => {
    const one = await server.serve();
    expect(await readyz(one.nerve.baseURL), "/readyz, nerve serving as nerve_app").toBe(200);
    await expect
      .poll(completed, { message: `a completed ${cleanupKind} in river_job`, timeout: 15_000 })
      .toBeGreaterThan(0);
    const reindex = await postgres.psql("nerve_app", "REINDEX INDEX CONCURRENTLY river_job_pkey;").then(
      () => "done",
      (error: Error) => error.message
    );
    expect(reindex, "REINDEX INDEX CONCURRENTLY river_job_pkey as nerve_app, as River reindexes daily").toBe("done");
    expect(readFileSync(one.log, "utf8"), "nerve's log").not.toContain("permission denied");
    drill.record({ runtimeRole: { completedCleanups: await completed(), reindex } });
    return one;
  });

  // M2-3: the database stops under a running nerve, stays down past River's leader lease and starts again; the times
  // compared are the database's
  await drill.step("the database down past River's lease: River leads again, its periodic jobs come back", async () => {
    const [before] = await db.query<{ at: string }>("SELECT now()::text AS at");
    const stopped = Date.now();
    await postgres.stop();
    await expect
      .poll(() => readyz(nerve.baseURL), { message: "/readyz with the database stopped", timeout: 30_000 })
      .toBe(503);
    // the outage's length, not a wait for an event: there is no database to ask meanwhile (its clock checks it after)
    await sleep(Math.max(0, stopped + outage - Date.now()));
    await postgres.start();
    await expect
      .poll(() => readyz(nerve.baseURL), { message: "/readyz after the database started", timeout: 60_000 })
      .toBe(200);
    // the completed cleanups finalized within 30 s after the database came up: two or more, so the period came back,
    // not only the one a new River leader runs as it starts
    const since = async () =>
      (
        await db.query<{ n: number; over: boolean }>(
          `SELECT count(*) FILTER (WHERE finalized_at > pg_postmaster_start_time()
                     AND finalized_at <= pg_postmaster_start_time() + interval '30 seconds')::int AS n,
                  now() > pg_postmaster_start_time() + interval '30 seconds' AS over
             FROM river_job WHERE kind = $1 AND state = 'completed'`,
          [cleanupKind]
        )
      )[0] ?? { n: 0, over: true };
    const settled = async () => {
      const row = await since();
      return row.n >= 2 || row.over;
    };
    await expect
      .poll(settled, { message: "two cleanups since the database came up, or 30 s", timeout: 45_000 })
      .toBe(true);
    const rows = await db.query(
      `SELECT pg_postmaster_start_time()::text AS up, id::int, state::text, created_at::text, finalized_at::text
         FROM river_job WHERE kind = $1 AND finalized_at > pg_postmaster_start_time() ORDER BY id`,
      [cleanupKind]
    );
    // how long the database was down, and whether River's leader was elected after it came up (a leader that kept its
    // lease keeps its elected_at)
    const [lease] = await db.query<{ down: number; elected: boolean }>(
      `SELECT extract(epoch FROM pg_postmaster_start_time() - $1::timestamptz)::float8 AS down,
              coalesce((SELECT bool_and(elected_at > pg_postmaster_start_time()) FROM river_leader), false) AS elected`,
      [before?.at]
    );
    const river = recordsOf(log).filter(({ msg }) => /leader|elect|^jobs /i.test(msg));
    drill.record({ restart: { before: before?.at, lease, cleanupsSinceUp: rows, river } });
    const { n } = await since();
    expect(n, `completed ${cleanupKind} within 30 s of the database coming up`).toBeGreaterThanOrEqual(2);
    expect(
      { pastTheLease: (lease?.down ?? 0) >= outage / 1000, electedAnew: lease?.elected },
      "the database down past River's lease, and River's leader elected after it came up"
    ).toEqual({ pastTheLease: true, electedAnew: true });
    expect(nerve.exitCode, "nerve kept running").toBeNull();
  });

  // M4-03, each sentence soft, so that a run on another locale shows them all
  await drill.step("locale, label folding and search in compose's locale", async () => {
    const [settings] = await db.query(
      `SELECT current_setting('server_encoding') AS server_encoding, datctype, datcollate, datlocprovider::text
         FROM pg_database WHERE datname = current_database()`
    );
    expect
      .soft(settings, "the database's encoding and locale: compose's POSTGRES_INITDB_ARGS (libc, which it names none)")
      .toEqual({
        server_encoding: postgres.compose.encoding,
        datctype: postgres.compose.locale,
        datcollate: postgres.compose.locale,
        datlocprovider: "c",
      });
    const token = (await login(api, server.email)).access_token;
    await createWorkspace(api, token, { name: "Checks", slug: "checks" });
    const project = await createProject(api, token, "checks", { name: "Checks", identifier: "CHECKS" });
    const label = async (name: string) => {
      const { error, response } = await api.POST("/api/v0/projects/{project_id}/labels", {
        params: { path: { project_id: project.id } },
        body: { name },
        headers: bearer(token),
      });
      return answer(response, error);
    };
    // README 运维's 数据库的 locale: a label's name folds by the database's LC_CTYPE (lower(name))
    const labels = [await label("Ä"), await label("ä")];
    expect
      .soft(labels, "the labels Ä, then ä: one name folded")
      .toEqual([{ status: 201 }, { status: 409, code: "project.label_name_taken" }]);
    // nerve serves as nerve_app; the expectations are I18's (e2e/stories/issue/i18-search.spec.ts)
    const short = await createIssue(api, token, project.id, { name: "中文" });
    const long = await createIssue(api, token, project.id, { name: "中文词" });
    const english = await createIssue(api, token, project.id, { name: "Deployment checklist" });
    const found = async (q: string) => (await searchIssues(api, token, "checks", { q })).data.map((row) => row.id);
    const search = { 中文: await found("中文"), 中文词: await found("中文词"), checklist: await found("checklist") };
    expect.soft(search, "the search of 中文, 中文词 and checklist").toEqual({
      中文: [short.id, long.id],
      中文词: [long.id],
      checklist: [english.id],
    });
    drill.record({ locale: settings, labels, search });
  });

  // spec §2.8 step 4: the server's defaults of the two connection parameters nerve sets on its own connections
  await drill.step("the server's defaults (evidence)", async () => {
    const [defaults] = await db.query(
      "SELECT current_setting('jit') AS jit, current_setting('plan_cache_mode') AS plan_cache_mode, version()"
    );
    drill.record({ serverDefaults: defaults });
  });

  // M2-3, the path M2 left to reading River's code: nerve started while the database is down serves, River's Start
  // fails and the jobs runner tries it again until the database is up. Step 1's nerve stops first, so that the cleanups
  // after are this nerve's River's; the times compared are the database's
  await drill.step("the database down when nerve starts: River starts once it is up", async () => {
    await nerve.stop();
    await postgres.stop();
    const later = await server.serve({}, async (starting) => {
      await expect
        .poll(() => messagesOf(starting), { message: `nerve's log, the database down: ${retrying}`, timeout: 15_000 })
        .toContain(retrying);
      await postgres.start();
    });
    expect(await readyz(later.nerve.baseURL), "/readyz once the database is up").toBe(200);
    const [{ up } = { up: "" }] = await db.query<{ up: string }>("SELECT pg_postmaster_start_time()::text AS up");
    await expect
      .poll(async () => (await completedJobsAfter(db, cleanupKind, up)).length, {
        message: `a completed ${cleanupKind} created after the database came up: River works`,
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    const runner = recordsOf(later.log).filter(({ msg }) => msg.startsWith("jobs "));
    drill.record({ downAtStart: { up, runner, cleanups: await completedJobsAfter(db, cleanupKind, up) } });
    const messages = messagesOf(later.log);
    expect(
      messages.slice(messages.indexOf(retrying)),
      "nerve's log: River's Start failed and was tried again, then the jobs started"
    ).toContain("jobs started");
    expect(later.nerve.exitCode, "nerve kept running").toBeNull();
  });
});
