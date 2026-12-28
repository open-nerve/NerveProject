import type { Page, TestInfo } from "@playwright/test";

import type { Api } from "../../fixtures/api";
import { accountId, anotherTabSignsIn, bearer, createPAT, emailFor } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { expectQuietConsole, requestsElsewhere, watchPage, type PageWatch } from "../../fixtures/browser";
import { tabKey } from "../../fixtures/cycle-pages";
import type { Database } from "../../fixtures/db";
import { tabTo } from "../../fixtures/intake-focus";
import { retryButton } from "../../fixtures/locators/controls";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// K10, an account's log of its API calls (M8 design 2 K10, 3.8; M8 P4 spec §2.9): the page version of
// k10-api-calls.spec.ts, under the personal settings' Developer group, next to the tokens. Every row comes from a real
// write through the API, a session's or a token's, which nerve's writer logs about a second later: the e2e nerve runs
// with NERVE_ENV=test, whose authenticated limit is 600000 a minute with a burst of 100000 a credential
// (server/configs/config.test.yaml, t10-ratelimit), so some sixty writes are far within it, and none is seeded by SQL.
// The database is polled for the rows before the page opens, and the page compared with those rows. Each property is a
// soft assertion (K11's precedent), so that a run names every sentence that fails.

const calls = "/api/v0/me/api-calls";
/** What the page says of the log, before it (account_settings.api_calls). */
const explained = [
  "Every authenticated write of your account (a create, a change, a delete) has a record here, made in a session or with a token alike.",
  "The web app's own writes in the background are among them: the recent visits it records as you open a page, your display preferences, and the autosave as you edit a description.",
  "A record holds the method, the address, the result, how long the call took, the IP and the client, never what the request or its answer carried. It is kept for 30 days.",
  "Not here: requests refused at sign-in or at the instance's rate limit (a 401 or a 429 an operation answers itself is here), a 400 for a malformed path parameter, addresses that are no API operation, a file's content uploaded or downloaded (it goes another way), and writes without an account, such as sign-up and sign-in.",
  "A record shows about a second after its call; under heavy load a few may rarely be dropped.",
];

/** A write of the account of token through the API, named by an X-Request-Id of this run: its id. */
async function written(api: Api, token: string, id: string): Promise<string> {
  const { response } = await api.PATCH("/api/v0/me", {
    body: { first_name: "Kay" },
    headers: { ...bearer(token), "X-Request-Id": id },
  });
  expect(response.status, `the write ${id}`).toBe(200);
  return id;
}

/** The request ids of the account's logged calls, newest first, as nerve lists them, once they are count. */
async function logged(db: Database, actor: string, count: number): Promise<string[]> {
  const read = () =>
    db.query<{ request_id: string }>(
      "SELECT request_id FROM api_activity_logs WHERE actor_id = $1 ORDER BY created_at DESC, id DESC",
      [actor]
    );
  await expect
    .poll(async () => (await read()).length, { message: `the writer logged ${count} calls`, timeout: 15_000 })
    .toBe(count);
  return (await read()).map((row) => row.request_id);
}

/** The request ids the log on page lists, in its order. */
const listed = (page: Page) => page.locator("tbody tr td:last-child button").allTextContents();
/** The row of the call of request id id on page. */
const rowOf = (page: Page, id: string) => page.locator("tbody tr", { has: page.getByRole("button", { name: id }) });

/**
 * How a page story ends (M8 P4 spec §2.9): the API failures it makes alone, and the browser's reports of them (errors);
 * no old API request, uncaught error, request to another origin or CSP violation; nothing else in the console.
 */
async function expectEnded(page: Page, watch: PageWatch, failures: string[] = [], errors: string[] = []) {
  expect.soft(watch.apiFailures, "the failed API requests").toEqual(failures);
  expect.soft([watch.oldApiRequests, watch.pageErrors], "old API requests, uncaught errors").toEqual([[], []]);
  expect.soft(requestsElsewhere(page, watch), "the page's requests to another origin").toEqual([]);
  expect.soft(watch.cspViolations, "the CSP violations").toEqual([]);
  await expectQuietConsole(page, watch, { errors });
}

/** An id for a request of this run of the test (the worker's database outlives it). */
const idFor = (testInfo: TestInfo, step: string) =>
  `k10p-${step}-${testInfo.testId}-${testInfo.repeatEachIndex}-${testInfo.retry}`;

// The log, reached by the keyboard next to the tokens, says what it records and what not, and lists the account's
// writes newest first, a session's and each token's by its name, fifty at first and the older ones after; a token
// chosen, its writes alone, asked of nerve by its id; all of them again.
test("K10 (page): the log says what it records and lists the account's writes newest first, by token too", async ({
  api,
  browserName,
  db,
  signedInPage,
}, testInfo) => {
  test.setTimeout(120_000);
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const actor = await accountId(api, tokens.access_token);
  // The session's writes: two tokens; bulk's fifty-five; then a change of the account by the session and deploy's one
  // write, the newest two, on the first page.
  const deploy = await createPAT(api, tokens.access_token, { label: "deploy" });
  const bulk = await createPAT(api, tokens.access_token, { label: "bulk" });
  await Promise.all(Array.from({ length: 55 }, (_, n) => written(api, bulk.token, idFor(testInfo, `bulk-${n}`))));
  const bySession = await written(api, tokens.access_token, idFor(testInfo, "session"));
  const byDeploy = await written(api, deploy.token, idFor(testInfo, "deploy"));
  // registerOnboarded's write and the two tokens' creation are the session's too: sixty in all.
  const all = await logged(db, actor, 60);

  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto("/settings/profile/api-tokens");
  await page.getByRole("button", { name: "Personal Access Tokens", exact: true }).focus();
  await tabTo(page, tabKey(browserName), page.getByRole("button", { name: "API Call Log", exact: true }), 2);
  await page.keyboard.press("Enter");
  await expectArrival(page, /\/settings\/profile\/api-calls$/);
  await Promise.all(
    explained.map((said, n) => expect.soft(page.getByText(said, { exact: true }), `explained, ${n + 1}`).toBeVisible())
  );

  // The first page, fifty, newest first; a token's row by its name, a session's as the session's.
  await expect.poll(() => listed(page), { message: "the first page" }).toHaveLength(50);
  expect.soft(await listed(page), "the first page: the fifty newest, as nerve logged them").toEqual(all.slice(0, 50));
  await expect.soft(rowOf(page, byDeploy), "deploy's write").toContainText(/PATCH \/api\/v0\/me.*200.*deploy/);
  await expect.soft(rowOf(page, bySession), "the session's write").toContainText(/PATCH \/api\/v0\/me.*200.*Session/);
  // The older records, by nerve's cursor: all sixty, and none to ask for after them.
  const older = page.getByRole("button", { name: "Older records", exact: true });
  await older.click();
  await expect.soft.poll(() => listed(page), { message: "the older records, after the first" }).toEqual(all);
  await expect.soft(older, "no older records past the last").toHaveCount(0);

  // deploy chosen: its write alone, asked by its id; all of them again.
  const filter = page.getByLabel("Token", { exact: true });
  const asked = page.waitForRequest((request) => new URL(request.url()).pathname === calls);
  await filter.selectOption({ label: "deploy" });
  expect.soft(new URL((await asked).url()).searchParams.get("api_token_id"), "deploy's id, asked").toBe(deploy.id);
  await expect.soft.poll(() => listed(page), { message: "deploy chosen: its write alone" }).toEqual([byDeploy]);
  await filter.selectOption({ label: "All" });
  await expect.soft
    .poll(async () => (await listed(page)).slice(0, 50), { message: "all again" })
    .toEqual(all.slice(0, 50));

  await expectEnded(page, watch);
});

// A read nerve fails is said with a retry, which lists the calls; a token that wrote nothing has none; another tab
// signing bob in makes the page his: one more read of the log, and his own calls.
test("K10 (page): the log's failed read has a retry, a token that wrote nothing has none, another sign-in shows its own", async ({
  api,
  browserName,
  context,
  db,
  signedInPage,
}, testInfo) => {
  test.setTimeout(90_000);
  const alice = await registerOnboarded(api, emailFor(testInfo, "alice"));
  const bobEmail = emailFor(testInfo, "bob");
  const bob = await registerOnboarded(api, bobEmail);
  const [aliceId, bobId] = await Promise.all([accountId(api, alice.access_token), accountId(api, bob.access_token)]);
  await createPAT(api, alice.access_token, { label: "fresh" });
  const bobs = await createPAT(api, bob.access_token, { label: "bob's" });
  await written(api, bobs.token, idFor(testInfo, "bob"));
  // alice's: her onboarding and the token's creation; bob's: those, and his token's write
  const [hers, his] = await Promise.all([logged(db, aliceId, 2), logged(db, bobId, 3)]);

  // alice's page, its first read refused by nerve (a route, once): said, with a retry, which lists her calls.
  const page = await signedInPage(alice);
  const watch = await watchPage(page);
  let refused = false;
  await page.route(
    (url) => url.pathname === calls,
    async (route) => {
      if (refused) return route.fallback();
      refused = true;
      return route.fulfill({ status: 500, contentType: "application/problem+json", body: "{}" });
    }
  );
  await page.goto("/settings/profile/api-calls");
  const alert = page.getByRole("alert");
  await expect.soft(alert, "the read's failure, said").toContainText("Something went wrong");
  await retryButton(alert).click();
  await expect.soft.poll(() => listed(page), { message: "retried: her calls" }).toEqual(hers);

  // A token that wrote nothing: none, said; all of hers again.
  const filter = page.getByLabel("Token", { exact: true });
  await filter.selectOption({ label: "fresh" });
  await expect
    .soft(page.getByText("This token has made no write requests yet.", { exact: true }), "none")
    .toBeVisible();
  await filter.selectOption({ label: "All" });
  await expect.poll(() => listed(page)).toEqual(hers);

  // Another tab signs bob in: the page is his, one more read of the log, his calls alone.
  const read = () => watch.apiRequests.filter((request) => request === `GET ${calls}`).length;
  const before = read();
  await (await anotherTabSignsIn(context, api, bobEmail)).close();
  await expect.soft.poll(() => listed(page), { message: "bob's page: his calls" }).toEqual(his);
  expect.soft(read() - before, "bob's page: one more read of the log").toBe(1);

  const failing = "Failed to load resource: the server responded with a status of 500 (Internal Server Error)";
  await expectEnded(page, watch, [`500 GET ${calls}`], browserName === "firefox" ? [] : [failing]);
});
