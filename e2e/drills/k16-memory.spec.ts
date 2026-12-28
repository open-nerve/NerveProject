/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type { TestInfo } from "@playwright/test";
import { expect } from "@playwright/test";

import { createApi, createProject, createWorkspace, slugFor, type Api } from "../fixtures/api";
import { bearer, createPAT, emailFor, login, password } from "../fixtures/auth";
import { createIssueComment } from "../fixtures/comments";
import { composeTest } from "../fixtures/compose";
import { createIssue } from "../fixtures/issues";
import { counts, measureFixture, type Measure, type Reading } from "../fixtures/measure";

// K16 and the rest of M2's handoff §2 (M8 P7c spec §2.11, R4–R6; M8 design §8.5): the release image installed on the
// example compose as README says, measured by fixtures/measure.ts, one installation a test. K16's: warmed up through
// the API and every asset of the web build, then idle, read at 60, 180 and 600 s after the warm-up's end; judged by
// RssAnon at 600 s (the owner, 2026-12-16, Q2), VmRSS, RssFile, memory.current and the 60 and 180 s reads recorded
// only; Go's heap from the first gctrace line 60 s after the warm-up; four argon2 logins at once, their peak and how
// long VmRSS takes to fall back. The other's: argon2's CPU, the failure gate's concurrency and what a request with a
// token costs (the list's memory and the body check are Go's benchmarks, run apart). Through
// playwright.release-measure.config.ts only (test:release-measure); local numbers are a preview, the amd64 runner's
// count (R5).

/** K16's line in bytes (the owner's answer to Q2): RssAnon × 1024 at 600 s idle under it; /proc's kB are KiB. */
const line = 50_000_000;
/** The idle reads, in seconds after the warm-up's end by the runtime clock: the method, not a wait for an event. */
const idle = [60, 180, 600] as const;
/**
 * What the warm-up's fetch of every asset may not get: the three paths references() reads in the text of an MCP server
 * that RapiDoc (the API docs' library) carries, ./manifest.json, ./runtime.js and ./workflow-runtime.js, which no page
 * asks for. Any other answer but 200 fails the warm-up: runtime-release has no build directory to name a file the fetch
 * missed (M8 P7c's whole-branch review, O5).
 */
const notFound = new Set(["/assets/manifest.json 404", "/assets/runtime.js 404", "/assets/workflow-runtime.js 404"]);
const root = path.resolve(import.meta.dirname, "../..");
const queries = path.join(root, "server/internal/modules/identity/adapter/postgres/queries");
const test = composeTest.extend<{ measure: Measure }>({ measure: measureFixture });

/** n accounts made by README's users create, as the first one is: their addresses. */
async function accounts(
  project: { compose: (args: string[], input?: string) => Promise<string> },
  info: TestInfo,
  label: string,
  n: number
) {
  const emails = Array.from({ length: n }, (_, k) => emailFor(info, `${label}-${k + 1}`));
  for (const email of emails) {
    // eslint-disable-next-line no-await-in-loop -- compose runs one users create at a time, as a person would
    await project.compose(["run", "--rm", "-T", "nerve", "users", "create", "--email", email], `${password}\n`);
  }
  return emails;
}

/** A call of the typed client that must answer 200, and the milliseconds it took. */
async function timed(title: string, call: () => Promise<{ response: Response; error?: unknown }>) {
  const at = performance.now();
  const { response, error } = await call();
  expect(response.status, `${title}: ${JSON.stringify(error)}`).toBe(200);
  return { call: title, status: response.status, ms: performance.now() - at };
}

/** The reads behind the home page, a work item's list and detail and the notifications, at once as a page sends them. */
async function pagesRead(api: Api, token: string, slug: string, projectId: string, issueId: string) {
  const auth = { headers: bearer(token) };
  const reads = [
    timed("listWorkspaces", () => api.GET("/api/v0/workspaces", auth)),
    timed("listRecentVisits", () =>
      api.GET("/api/v0/workspaces/{slug}/recent-visits", { params: { path: { slug } }, ...auth })
    ),
    timed("listIssues", () =>
      api.GET("/api/v0/projects/{project_id}/issues", { params: { path: { project_id: projectId } }, ...auth })
    ),
    timed("getIssue", () => api.GET("/api/v0/issues/{issue_id}", { params: { path: { issue_id: issueId } }, ...auth })),
    timed("listIssueActivities", () =>
      api.GET("/api/v0/issues/{issue_id}/activities", { params: { path: { issue_id: issueId } }, ...auth })
    ),
    timed("listIssueComments", () =>
      api.GET("/api/v0/issues/{issue_id}/comments", { params: { path: { issue_id: issueId } }, ...auth })
    ),
    timed("listNotifications", () =>
      api.GET("/api/v0/workspaces/{slug}/notifications", { params: { path: { slug } }, ...auth })
    ),
    timed("getNotificationUnreadCount", () =>
      api.GET("/api/v0/workspaces/{slug}/notifications/unread-count", { params: { path: { slug } }, ...auth })
    ),
  ];
  return Promise.all(reads);
}

const kB = (reading: Reading) =>
  `VmRSS ${reading.VmRSS} kB, RssAnon ${reading.RssAnon} kB, RssFile ${reading.RssFile} kB, memory.current ${reading["memory.current"]} bytes`;

// The release image, installed on the example compose as README says, warmed up through the API and every asset of its
// web build, idles with RssAnon under 50×10⁶ bytes at 600 s (VmRSS, RssFile and memory.current recorded at 60, 180 and
// 600 s); Go's heap from the first gctrace line 60 s after the warm-up, and four argon2 logins at once, their peak and
// fall back (M2-2).
test("K16 (drill): the release image, installed as README says, idles under 50×10⁶ bytes of RssAnon", async ({
  installed,
  measure,
}, info) => {
  const api = createApi(installed.baseURL);
  const peakers = await accounts(installed.project, info, "peak", 4);
  await measure.start("k16-memory");
  const before = await measure.read();

  // The warm-up (M8 design §8.5): one login (one argon2), the data the reads show, every asset, the pages' reads.
  const begun = performance.now();
  const token = (await login(api, installed.email)).access_token;
  const loggedIn = (performance.now() - begun) / 1000;
  const slug = slugFor(info, "k16");
  await createWorkspace(api, token, { name: "Measured", slug });
  const project = await createProject(api, token, slug, { name: "Measured", identifier: "MEAS" });
  const issue = await createIssue(api, token, project.id, { name: "Measured first" });
  await createIssue(api, token, project.id, { name: "Measured second" });
  await createIssue(api, token, project.id, { name: "Measured third" });
  await createIssueComment(api, token, issue.id, "<p>Measured.</p>");
  const assets = await measure.assets(installed.baseURL);
  const reads = await pagesRead(api, token, slug, project.id, issue.id);
  const end = performance.now();
  const warmUp = (end - begun) / 1000;
  const age = await measure.age();
  measure.record({ before, warmUp: { seconds: warmUp, login: loggedIn, assets, reads }, age });
  // recorded first, so that a failure keeps the assets in the evidence (the limited re-review's O5)
  expect(
    assets.notOk.filter((one) => !notFound.has(one)),
    "the assets that answered other than 200, beyond the three known 404s"
  ).toEqual([]);
  // the zero of gctrace's times is the warm-up's end: A is nerve's age then, which the warm-up lies within (re-123 I5)
  expect(
    age.age,
    `A, nerve's age at the warm-up's end (${age.age} s), against the warm-up's own ${warmUp} s`
  ).toBeGreaterThanOrEqual(warmUp);

  const reading: Partial<Record<(typeof idle)[number], Reading & { seconds: number }>> = {};
  const readAt = async (at: (typeof idle)[number]) => {
    await sleep(Math.max(0, end + at * 1000 - performance.now()));
    reading[at] = { seconds: (performance.now() - end) / 1000, ...(await measure.read()) };
  };
  for (const at of idle) {
    // eslint-disable-next-line no-await-in-loop -- the reads at 60, 180 and 600 s are the method itself
    await readAt(at);
  }
  const [r60, r180, r600] = idle.map((at) => reading[at]);
  if (!r60 || !r180 || !r600) throw new Error("an idle read is missing");

  // argon2's peak: four accounts log in at once while VmRSS is read every 200 ms; then VmHWM, which Linux updates lazily
  const samples: number[] = [];
  const sampling = { on: true };
  const sampler = (async () => {
    const from = performance.now();
    for (let k = 1; sampling.on; k++) {
      // eslint-disable-next-line no-await-in-loop -- one read every 200 ms while the logins run
      samples.push((await measure.read()).VmRSS);
      // eslint-disable-next-line no-await-in-loop -- the next 200 ms tick
      await sleep(Math.max(0, from + k * 200 - performance.now()));
    }
  })();
  const logins = await Promise.all(
    peakers.map(async (email) => {
      const at = performance.now();
      await login(api, email);
      return (performance.now() - at) / 1000;
    })
  ).finally(() => {
    sampling.on = false;
  });
  await sampler;
  const afterPeak = await measure.read();
  // the fall back: a read every 5 s until VmRSS is within 2 MiB of its 600 s read, for 180 s at most
  const target = r600.VmRSS + 2048;
  const fell = performance.now();
  const trail: number[] = [];
  let back: number | null = null;
  for (let k = 1; k <= 36 && back === null; k++) {
    // eslint-disable-next-line no-await-in-loop -- every 5 s: the method
    await sleep(Math.max(0, fell + k * 5000 - performance.now()));
    // eslint-disable-next-line no-await-in-loop -- the read of this tick
    const vmRSS = (await measure.read()).VmRSS;
    trail.push(vmRSS);
    if (vmRSS <= target) back = (performance.now() - fell) / 1000;
  }

  const gc = await measure.gctrace();
  const chosen = gc.find((one) => one.at >= age.age + 60);
  const bytes = r600.RssAnon * 1024;
  const peak = {
    logins,
    samples: samples.length,
    VmRSS: Math.max(...samples, afterPeak.VmRSS),
    VmHWM: afterPeak.VmHWM,
  };
  measure.record({
    idle: { 60: r60, 180: r180, 600: r600 },
    gc: {
      lines: gc.length,
      A: age.age,
      warmUp,
      chosen: chosen ?? null,
      sinceWarmUp: chosen ? chosen.at - age.age : null,
    },
    peak,
    fallBack: { target, seconds: back ?? "not back within 180 s", trail },
    judgement: {
      RssAnonBytes: bytes,
      line,
      verdict: bytes < line ? "under" : "at or over",
      judged: "RssAnon at 600 s",
    },
  });
  const missing = Object.entries({
    ...peak,
    logins: Math.max(...logins),
    assets: assets.files,
    bytes: assets.bytes,
    A: age.age,
  })
    .filter(([, value]) => !Number.isFinite(value) || value <= 0)
    .map(([key]) => key);
  expect(missing, "numbers the measurement did not take").toEqual([]);
  expect(chosen, `a gctrace line at or after A + 60 s (A = ${age.age} s; ${gc.length} lines)`).toBeDefined();
  expect((chosen?.at ?? 0) - age.age, "the chosen gctrace line: 60 s or more after the warm-up").toBeGreaterThanOrEqual(
    60
  );
  expect(
    (chosen?.at ?? 0) - age.age,
    `the chosen gctrace line: before the 600 s read (${r600.seconds} s)`
  ).toBeLessThan(r600.seconds);
  const all = `600 s: ${kB(r600)}; 180 s: ${kB(r180)}; 60 s: ${kB(r60)}`;
  expect(
    bytes,
    `K16's line: RssAnon at 600 s idle × 1024 under ${line} bytes (VmRSS and RssFile recorded only); ${all}`
  ).toBeLessThan(line);
});

// Argon2's CPU at a login and a password change, the failure gate under 30 to 120 concurrent requests with no 429 up
// to 60, and what a request with a token costs, each class's every answer 200 (M2-2).
test("the M2 handoff's measurements (drill): what argon2, the failure gate and a request with a token cost", async ({
  installed,
  measure,
}, info) => {
  const api = createApi(installed.baseURL);
  const cpu = await accounts(installed.project, info, "cpu", 5);
  await measure.start("m2-measurements");
  // nerve's CPU (its cgroup's usage_usec, which the sidecar's own reads are not in) and the wall clock of one call
  const costOf = async (call: () => Promise<unknown>) => {
    const before = (await measure.read()).usage_usec;
    const at = performance.now();
    await call();
    const ms = performance.now() - at;
    return { ms, cpuMs: ((await measure.read()).usage_usec - before) / 1000 };
  };

  // ① each account logs in twice, 2 s apart (login_ip refills one a 2 s, login_ip_email's burst 5); then three password
  // changes, each a verification and a hash (password_user's burst 5). Sign-up is off in prod: its hash costs a login's
  // verification, argon2id with the same parameters.
  const logins: { ms: number; cpuMs: number }[] = [];
  let last = 0;
  let token = "";
  const signIn = async (email: string) => {
    token = (await login(api, email)).access_token;
  };
  for (const email of [...cpu, ...cpu]) {
    // eslint-disable-next-line no-await-in-loop -- 2 s between logins: the login buckets' refill, not a wait for an event
    await sleep(Math.max(0, last + 2000 - performance.now()));
    last = performance.now();
    // eslint-disable-next-line no-await-in-loop -- one login at a time: what each costs
    logins.push(await costOf(() => signIn(email)));
  }
  const changes: { ms: number; cpuMs: number }[] = [];
  for (const k of [1, 2, 3]) {
    const body = { current_password: k === 1 ? password : `${password}-${k - 1}`, new_password: `${password}-${k}` };
    // eslint-disable-next-line no-await-in-loop -- each change starts from the password the one before set
    const cost = await costOf(async () => {
      const { response, error } = await api.POST("/api/v0/me/change-password", { body, headers: bearer(token) });
      expect(response.status, `change the password (${k}): ${JSON.stringify(error)}`).toBe(204);
    });
    changes.push(cost);
  }
  measure.record({
    "① argon2": {
      logins,
      changes,
      register:
        "sign-up is off in prod (auth.signup_enabled false): a hash costs what a login's verification does, argon2id m=19456 KiB, t=2, p=1",
    },
  });

  // ③ the failure gate: one client's access token, 30, 60, 90 and 120 getMe at once, 10 s apart; each 429's bucket
  // from nerve's "rate limited" log record of its request id (every 429's code is rate_limited)
  const owner = (await login(api, installed.email)).access_token;
  const rounds: { n: number; answers: { id: string; status: number; code?: string }[] }[] = [];
  for (const n of [30, 60, 90, 120]) {
    // eslint-disable-next-line no-await-in-loop -- 10 s between rounds: the method (the authenticated bucket refills)
    if (rounds.length > 0) await sleep(10_000);
    const ids = Array.from({ length: n }, (_, k) => `gate-${n}-${k}`);
    // eslint-disable-next-line no-await-in-loop -- a round at a time, its requests all at once
    const answers = await Promise.all(
      ids.map(async (id) => {
        const { response, error } = await api.GET("/api/v0/me", { headers: { ...bearer(owner), "X-Request-Id": id } });
        return { id, status: response.status, code: error?.code };
      })
    );
    rounds.push({ n, answers });
  }
  const buckets = new Map<string, string>();
  for (const text of (await installed.project.compose(["logs", "--no-color", "--no-log-prefix", "nerve"])).split(
    "\n"
  )) {
    if (!text.startsWith("{")) continue;
    const record = JSON.parse(text) as { msg?: string; request_id?: string; bucket?: string };
    if (record.msg === "rate limited" && record.request_id) buckets.set(record.request_id, record.bucket ?? "");
  }
  const gate = rounds.map(({ n, answers }) => {
    const limited = answers.filter((answer) => answer.status === 429);
    return {
      concurrent: n,
      statuses: counts(answers.map((answer) => answer.status)),
      tooMany: limited.length,
      codes: counts(limited.map((answer) => answer.code ?? "")),
      buckets: counts(limited.map((answer) => buckets.get(answer.id) ?? "no log record")),
    };
  });
  measure.record({ "③ failure gate": gate });
  // each 429's bucket from nerve's record of its request id: none without one (M8 P7c's whole-branch review, O5)
  expect(
    gate.reduce((sum, round) => sum + (round.buckets["no log record"] ?? 0), 0),
    `③: 429s with no "rate limited" record of their request id in nerve's log: ${JSON.stringify(gate)}`
  ).toBe(0);
  for (const round of gate.filter(({ concurrent }) => concurrent <= 60)) {
    expect(
      round.tooMany,
      `③: no 429 among ${round.concurrent} concurrent getMe (the gate's 60 units): ${JSON.stringify(round)}`
    ).toBe(0);
  }

  // ⑤ a class at a time: getInstance (public, the client IP's anonymous bucket: every request through compose's port
  // comes from one gateway address), getMe with the access token, getMe with a PAT; then each query authentication
  // reads, run once by EXPLAIN (ANALYZE, BUFFERS)
  const pat = (await createPAT(api, owner)).token;
  await measure.each("getInstance", () => api.GET("/api/v0/instance"));
  await measure.each("getMe (access token)", () => api.GET("/api/v0/me", { headers: bearer(owner) }));
  await measure.each("getMe (PAT)", () => api.GET("/api/v0/me", { headers: bearer(pat) }));
  const [session] = await installed.db.query<{ id: string }>(
    "SELECT id::text AS id FROM auth_sessions WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1"
  );
  const [hashed] = await installed.db.query<{ hash: string }>(
    "SELECT encode(token_hash, 'hex') AS hash FROM api_tokens ORDER BY created_at DESC LIMIT 1"
  );
  expect(
    [session?.id, hashed?.hash].every((value) => /^[\da-f-]+$/.test(value ?? "")),
    "a session and a PAT to explain"
  ).toBe(true);
  const explain = async (file: string, name: string, argument: string, value: string) => {
    const block = readFileSync(path.join(queries, file), "utf8")
      .split(/^-- name: /m)
      .find((one) => one.startsWith(`${name} `));
    const sql = (block ?? "")
      .split("\n")
      .filter((one) => one && !one.startsWith("--") && !one.startsWith(name))
      .join("\n")
      .replace(`sqlc.arg(${argument})`, value);
    expect(sql, `${name} in ${file}, with its argument`).toMatch(
      /^SELECT[\s\S]*WHERE[\s\S]*'[\da-fx\\-]+'::(?:uuid|bytea);$/
    );
    const psql = ["exec", "-T", "db", "psql", "-U", "nerve", "-d", "nerve", "-X", "-v", "ON_ERROR_STOP=1", "-f", "-"];
    return (await installed.project.compose(psql, `EXPLAIN (ANALYZE, BUFFERS) ${sql}\n`))
      .trim()
      .split("\n")
      .map((one) => one.trimEnd());
  };
  measure.record({
    "⑤ queries": {
      GetSessionCredential: await explain("sessions.sql", "GetSessionCredential", "id", `'${session?.id}'::uuid`),
      GetAPITokenByHash: await explain(
        "api_tokens.sql",
        "GetAPITokenByHash",
        "token_hash",
        `'\\x${hashed?.hash}'::bytea`
      ),
    },
  });
  const numbers = [...logins, ...changes].flatMap(({ ms, cpuMs }) => [ms, cpuMs]);
  expect(
    numbers.filter((value) => !Number.isFinite(value) || value < 0),
    "① numbers the measurement did not take"
  ).toEqual([]);
});
