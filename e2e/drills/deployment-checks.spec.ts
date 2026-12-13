/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";

import { expect } from "@playwright/test";

import { answer, createProject, createWorkspace } from "../fixtures/api";
import { bearer, login } from "../fixtures/auth";
import { drillTest as test } from "../fixtures/drill";
import { createIssue, searchIssues } from "../fixtures/issues";

// The deployment checks (M8 P7b spec §2.8; M8 design §8.4): what M2's handoff §3 (M2-3) and M4's M8-03 (M4-03) ask of a
// deployment, on compose's PostgreSQL (18.7 by digest, C.UTF-8) with README's two roles and nerve serving as the
// runtime role. M2-3: /readyz, River's jobs and its daily reindex on deploy/runtime-grants.sql alone, and River's
// periodic jobs back after the database restarts. M4-03: compose's locale, the folding of label names in it, and the
// search of Chinese and English words. The connection parameters' half is
// server/internal/platform/postgres/pool_test.go's (spec §2.3); the evidence keeps the server's own defaults. It runs
// through playwright.release-drill.config.ts only (spec R13).

const cleanupKind = "identity.cleanup_expired_sessions";
const readyz = (baseURL: string) =>
  fetch(`${baseURL}/readyz`, { signal: AbortSignal.timeout(5_000) }).then(
    (res) => res.status,
    () => 0 // no answer
  );

test("deployment checks (drill): on compose's PostgreSQL with README's two roles, nerve serves as the runtime role, River's periodic jobs come back after the database restarts, and labels fold and search finds Chinese and English words in compose's locale", async ({
  drill,
}) => {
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
  const { nerve, api } = await drill.step("the runtime role: /readyz, River's jobs, its reindex", async () => {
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

  // M2-3: the database stops and starts again under a running nerve; the times are the database's
  await drill.step("the database restarts: River's periodic jobs come back", async () => {
    await postgres.stop();
    await expect
      .poll(() => readyz(nerve.baseURL), { message: "/readyz with the database stopped", timeout: 30_000 })
      .toBe(503);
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
    drill.record({ restart: { cleanupsSinceUp: rows } });
    const { n } = await since();
    expect(n, `completed ${cleanupKind} within 30 s of the database coming up`).toBeGreaterThanOrEqual(2);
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
});
