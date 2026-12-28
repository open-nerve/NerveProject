import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import type { BrowserContext, Locator, Page, Request } from "@playwright/test";

import { createWorkspace, slugFor } from "../../fixtures/api";
import { emailFor, recordOf } from "../../fixtures/auth";
import { addressIs } from "../../fixtures/auth-pages";
import { expectQuietConsole, requestsElsewhere, watchPage } from "../../fixtures/browser";
import { tabKey } from "../../fixtures/cycle-pages";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// K11, the public API document (M8 design §2 K11, §3.9; M8 P3b spec §2.10). K11 (API): nerve gives anyone, without a
// token, GET /api/v0/openapi.json: the bytes the repository holds (make gen-web writes them, bin/nerve embeds them),
// uncompressed, with an ETag of their SHA-256 that answers 304, to be revalidated each time (Cache-Control: no-cache,
// the owner's exception to /api/'s no-store, 2026-12-09). K11 (page): /api-docs shows the document with RapiDoc (M8 P3b
// T3's ruling) under webui's CSP, signed out and, opened from the help menu, signed in. The page sends nothing to
// another origin, keeps nothing in the browser and fetches the document without the session's token.
//
// What the window past the page's exit proves depends on the engine (M8 P3b T3's positive control: a same-origin
// sendBeacon and keepalive fetch sent in pagehide). Firefox and WebKit report such requests to the context's request
// listener, so there the window shows that leaving the page sends nothing more. Chromium reports none of them, though
// nerve receives them: in Chromium the window is only a negative wait and proves nothing about what a page sends as it
// leaves; there the defence is the CSP (connect-src 'self') and the static scan of the docs page's chunks (M8 P3b spec
// §2.3, condition 8), not this story.

/** The document bin/nerve embeds, as the repository holds it. */
const documentBytes = readFileSync(new URL("../../../server/internal/platform/apidoc/openapi.json", import.meta.url));
const contract = JSON.parse(documentBytes.toString("utf8")) as {
  paths: Record<string, Record<string, { summary?: string; "x-problem-codes"?: string[] }>>;
  webhooks: Record<string, unknown>;
};
const methods = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
/** Every operation of the document: its path, its summary and its problem codes. */
const operations = Object.entries(contract.paths).flatMap(([route, item]) =>
  Object.entries(item)
    .filter(([method]) => methods.has(method))
    .map(([, operation]) => ({ route, summary: operation.summary ?? "", codes: operation["x-problem-codes"] ?? [] }))
);
/** The names of the document's webhooks: items, the events a webhook is sent. */
const webhookNames = Object.keys(contract.webhooks);
/** The top-level properties of issue.updated's payload, the envelope's and the event's own. */
const envelope = ["id", "type", "occurred_at", "workspace_id", "actor_id", "data", "changes"];
/** RapiDoc's switches the page turns off: try it, authentication, and whatever loads, keeps or sends anything. */
const switches = (
  "allow-try allow-authentication persist-auth allow-server-selection allow-spec-url-load allow-spec-file-load " +
  "allow-spec-file-download mcp mock-server update-route"
).split(" ");
/** The controls that would send a request or take a token: none is on the page. */
const tryIt = /^\s*(?:try(?: it(?: out)?)?|authori[sz]e|send(?: (?:api )?request)?|execute|test request|run)\s*$/i;
/** The docs page's own chunks, at most, gzip -9 (M8 design §3.9, the drafter's figure): 600 KiB. */
const chunkLimit = 614_400;
/** How long the story watches after the page is left: a negative observation window, not a wait for anything. */
const exitWindow = 6_000;

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

// RapiDoc draws the whole document into its shadow tree, some 4 MB of DOM: a trace's DOM snapshot at each action, some
// 200 of them as the keyboard goes through the navigation, would take half a minute. A failure's trace keeps its
// actions, screenshots and network, without the snapshots.
test.use({ trace: { mode: "retain-on-failure", snapshots: false } });

// Anyone, without a token, gets the API document: the repository's openapi.json byte for byte, uncompressed, its ETag
// the SHA-256 of those bytes, the same each time, to be revalidated (no-cache); an If-None-Match of it answers 304
// without a body.
test("K11 (API): anyone, without a token, gets the API document", async ({ request }) => {
  const answer = await request.get("/api/v0/openapi.json");
  expect(answer.status()).toBe(200);
  const headers = answer.headers();
  expect(headers["content-type"]).toBe("application/json");
  expect(headers["content-encoding"]).toBeUndefined();
  expect(headers["cache-control"]).toBe("no-cache");
  const body = await answer.body();
  expect(
    body.equals(documentBytes),
    `the body (${body.length} bytes, SHA-256 ${sha256(body)}) is the repository's openapi.json (${documentBytes.length} bytes, ${sha256(documentBytes)})`
  ).toBe(true);
  const etag = `"${sha256(body)}"`;
  expect(headers.etag).toBe(etag);
  expect((await request.get("/api/v0/openapi.json")).headers().etag).toBe(etag);

  const unchanged = await request.get("/api/v0/openapi.json", { headers: { "If-None-Match": etag } });
  expect(unchanged.status()).toBe(304);
  expect(await unchanged.body()).toHaveLength(0);
  expect(unchanged.headers()["cache-control"]).toBe("no-cache");
  expect(unchanged.headers().etag).toBe(etag);
});

/**
 * Every request of context from now on, of each of its pages: a tab it opens too, whose first requests come before
 * waitForEvent("page") resolves. Call it before the context's first navigation.
 */
function requestsOf(context: BrowserContext): Request[] {
  const sent: Request[] = [];
  context.on("request", (request) => sent.push(request));
  return sent;
}

/** The requests among sent to the API of nerve at origin. */
const toApi = (sent: Request[], origin: string) =>
  sent.filter((request) => {
    const address = new URL(request.url());
    return address.origin === origin && address.pathname.startsWith("/api/");
  });

/** requests as "<method> <path>", sorted: a request sent once is listed once. */
const calls = (requests: Request[]) => requests.map((r) => `${r.method()} ${new URL(r.url()).pathname}`).toSorted();

/** The requests among sent to an origin other than nerve's at origin (about:blank, where a page is left, is none). */
const elsewhere = (sent: Request[], origin: string) =>
  sent.map((request) => request.url()).filter((url) => !url.startsWith("about:") && new URL(url).origin !== origin);

/** The scripts, styles and fonts among sent that nerve at origin served, by path. */
const assetsOf = (sent: Request[], origin: string) => [
  ...new Set(
    sent
      .map((request) => new URL(request.url()))
      .filter((address) => address.origin === origin && /\.(?:js|mjs|css|woff2?|ttf|otf)$/.test(address.pathname))
      .map((address) => address.pathname)
  ),
];

/** What page's origin keeps in the browser: localStorage, sessionStorage, IndexedDB's databases by name, cookies. */
async function storageOf(page: Page) {
  const kept = await page.evaluate(async () => {
    const [local, session] = [localStorage, sessionStorage].map((storage) =>
      Object.fromEntries(
        Object.keys(storage)
          .toSorted()
          .map((key) => [key, storage.getItem(key)])
      )
    );
    const databases =
      "databases" in indexedDB ? (await indexedDB.databases()).map(({ name }) => name ?? "").toSorted() : "not listed";
    return { local, session, databases, cookie: document.cookie };
  });
  const cookies = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).toSorted();
  return { ...kept, cookies };
}

/** text lowercased, its whitespace squashed, without the invisible breaks a renderer puts in a long path. */
const squash = (text: string) =>
  text
    .replace(/[\u200B\u00AD\u2060]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

/** The text page shows, shadow trees included (innerText stops at a shadow root), squashed. */
async function shownText(page: Page): Promise<string> {
  const text = await page.evaluate(() => {
    const parts = [document.body.innerText];
    const visit = (scope: Document | ShadowRoot) => {
      for (const host of Array.from(scope.querySelectorAll("*"))) {
        if (!host.shadowRoot) continue;
        for (const child of Array.from(host.shadowRoot.children))
          if (child instanceof HTMLElement && child.tagName !== "STYLE") parts.push(child.innerText);
        visit(host.shadowRoot);
      }
    };
    visit(document);
    return parts.join("\n");
  });
  return squash(text);
}

/** Where the keyboard's focus came to rest, followed into shadow roots: its element's text and how it shows. */
type Focus = { found: boolean; presses: number; text?: string; focusVisible?: boolean; outline?: string };

/** Presses key on page, a press after another, until the focus is on an element whose text is entry: max at most. */
async function tabTo(page: Page, key: string, entry: RegExp, max: number, presses = 1): Promise<Focus> {
  await page.keyboard.press(key);
  const focus = await page.evaluate(() => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    if (!(element instanceof HTMLElement) || element === document.body) return undefined;
    const style = getComputedStyle(element);
    return {
      text: `${element.getAttribute("aria-label") ?? ""} ${element.innerText}`.replace(/\s+/g, " ").trim(),
      focusVisible: element.matches(":focus-visible"),
      outline: `${style.outlineStyle} ${style.outlineWidth}`,
    };
  });
  if (focus && entry.test(focus.text)) return { found: true, presses, ...focus };
  return presses >= max ? { found: false, presses } : tabTo(page, key, entry, max, presses + 1);
}

/** Opens entry of the docs page's navigation by the keyboard alone, from where the focus is: content comes into view. */
async function openByKeyboard(page: Page, key: string, entry: RegExp, content: Locator): Promise<Focus> {
  const focus = await tabTo(page, key, entry, 600);
  expect
    .soft(focus, `the keyboard reaches ${entry}, its focus shown`)
    .toMatchObject({ found: true, focusVisible: true, outline: expect.not.stringMatching(/^none /) });
  if (focus.found) {
    await page.keyboard.press("Enter");
    await expect.soft(content, `Enter on ${entry} brings its content into view`).toBeInViewport();
  }
  return focus;
}

/** Leaves page as a person leaves a tab: hidden (visibilitychange), then another document (pagehide); then watches. */
async function leave(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.goto("about:blank");
  await page.waitForTimeout(exitWindow);
}

/**
 * The names RapiDoc's navigation lists the webhooks: items by (use-path-in-nav-bar), sorted: a name listed twice is
 * there twice. Each entry's own, not the page's text, where a webhook's name is also in its family's payload type enum.
 */
const webhooksListed = async (page: Page) =>
  (await page.locator("a.nav-bar-path:has(.nav-bar-webhook) .mono-font").allTextContents())
    .map((name) => name.replace(/[\u200B\u00AD\u2060]/g, "").trim())
    .toSorted();

/** The heading of the section RapiDoc draws for an operation or a webhooks: item, found within that section alone. */
const heading = (page: Page, section: string, name: string) => page.locator(section).getByRole("heading", { name });
/** The heading of the document's first operation: RapiDoc has drawn the document. */
const drawn = (page: Page) => heading(page, "#get-instance", "Describe this instance");

// Each property is a soft assertion, so that a run names every one that fails, not only the first.
// /api-docs shows every operation and webhooks: item, issue.updated's payload and the keyboard's way to them, under
// webui's CSP with no violation, nothing sent elsewhere, nor after the page is left in the engines that report it, no
// try it, nothing kept, its chunks within 600 KiB; signed in, the help menu opens it in a new tab whose request for
// the document carries no token, the sign-in unchanged.
test("K11 (page): /api-docs shows every operation and webhook, under the CSP and by the keyboard, and sends nothing elsewhere", async ({
  api,
  browser,
  browserName,
  nerve,
  request,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  // two pages and their windows past the exit, a baseline, and the keyboard's way past every operation
  test.setTimeout(120_000);
  const origin = new URL(nerve.baseURL).origin;
  // The counting server, another origin: the test's own HTTP server on 127.0.0.1 (listen(0)), which records each
  // request it is sent. The page's query names its port, which the page ignores: it is there for a page that would
  // send elsewhere (M8 P3b spec §2.10).
  const port = new URL(webhookReceiver.url("/")).port;

  const { baseStorage, baseAssets, context, sent, docs, watch } = await test.step("① Signed out", async () => {
    // The baseline: what the sign-in page keeps and loads, in a new signed-out context of this engine.
    const baseContext = await browser.newContext({ baseURL: nerve.baseURL });
    const baseSent = requestsOf(baseContext);
    const signIn = await baseContext.newPage();
    await signIn.goto("/");
    await expect(signIn.getByLabel("Email", { exact: true })).toBeVisible();
    await signIn.waitForLoadState("networkidle");
    const baseStorage = await storageOf(signIn);
    const baseAssets = assetsOf(baseSent, origin);
    await baseContext.close();
    const context = await browser.newContext({ baseURL: nerve.baseURL });
    const sent = requestsOf(context);
    const docs = await context.newPage();
    const watch = await watchPage(docs);
    const csp = (await docs.goto(`/api-docs?p3b-probe=${port}`))?.headers()["content-security-policy"] ?? "";
    expect.soft(csp, "the document's CSP, webui's").toMatch(/^default-src 'self'; script-src 'self'/);
    expect.soft(csp, "the document's CSP, webui's, with no worker-src").not.toContain("worker-src");
    await expect.soft(docs, "signed out, the page stays").toHaveURL(addressIs(`${origin}/api-docs?p3b-probe=${port}`));
    await expect(drawn(docs)).toBeVisible({ timeout: 30_000 });
    return { baseStorage, baseAssets, context, sent, docs, watch };
  });

  await test.step("Every operation's path, summary and problem codes, in the page's text at once; every webhooks", async () => {
    // Item, in the navigation by its name, each once; a few of them seen.
    const shown = await shownText(docs);
    const seen = {
      paths: [...new Set(operations.map(({ route }) => route.toLowerCase()))].filter(
        (route) => !shown.replaceAll(" ", "").includes(route)
      ),
      summaries: operations.map(({ summary }) => summary).filter((summary) => !shown.includes(squash(summary))),
      codes: [...new Set(operations.flatMap(({ codes }) => codes))].filter((code) => !shown.includes(code)),
      webhooks: await webhooksListed(docs),
    };
    expect
      .soft(
        seen,
        `what the page leaves out of ${operations.length} operations, and the ${webhookNames.length} webhooks its navigation lists`
      )
      .toEqual({ paths: [], summaries: [], codes: [], webhooks: webhookNames.toSorted() });
    await Promise.all(
      [operations[0]?.summary ?? "", operations.at(-1)?.summary ?? "", "issue.updated"].map((text) =>
        expect.soft(docs.getByText(text).first(), `${text} shown`).toBeVisible()
      )
    );
  });

  await test.step("No try it: no control that sends or authorizes, no field for a token", async () => {
    // And RapiDoc's switches as the page set them.
    const controls = docs.getByRole("button", { name: tryIt }).or(docs.getByRole("link", { name: tryIt }));
    const tokenFields = docs.locator("input[type=password], input[placeholder*=token i], input[placeholder*=bearer i]");
    expect
      .soft(
        { controls: await controls.allInnerTexts(), tokenFields: await tokenFields.count() },
        "try it, token fields"
      )
      .toEqual({ controls: [], tokenFields: 0 });
    const effective = await docs
      .locator("rapi-doc")
      .evaluate((element, names) => names.map((name) => `${name}=${element.getAttribute(name)}`), switches);
    expect.soft(effective, "RapiDoc's switches, as its element holds them").toEqual(switches.map((s) => `${s}=false`));
  });

  const { operation, webhook } =
    await test.step("The keyboard alone, from the page's start: to an operation in the navigation, and on to a webhooks", async () => {
      // Item.
      const key = tabKey(browserName);
      const operation = await openByKeyboard(docs, key, /^GET \/api\/v0\/instance$/, drawn(docs));
      const changed = heading(docs, "#a-work-item-changed", "A work item changed");
      const webhook = await openByKeyboard(docs, key, /^POST WEBHOOK issue\.updated$/, changed);
      // issue.updated's payload, one click away
      const payload = docs.locator("#a-work-item-changed");
      await payload.getByRole("button", { name: "SCHEMA" }).first().click();
      await Promise.all(
        envelope.map((name) =>
          expect.soft(payload.locator(`.key-label[title="${name}"]`).first(), `issue.updated's ${name}`).toBeVisible()
        )
      );
      return { operation, webhook };
    });

  const docsAssets = assetsOf(sent, origin);
  const { extra, extraGzip } =
    await test.step("What the docs page loaded beyond what the sign-in page loads, as nerve serves it, gzip -9", async () => {
      const extra = await Promise.all(
        docsAssets
          .filter((asset) => !baseAssets.includes(asset))
          .map(async (asset) => {
            const bytes = await (await request.get(asset)).body();
            return { asset, bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
          })
      );
      const extraGzip = extra.reduce((sum, { gzip }) => sum + gzip, 0);
      expect.soft(extraGzip, "the docs page's own chunks, gzip -9").toBeLessThanOrEqual(chunkLimit);
      return { extra, extraGzip };
    });
  const storage =
    await test.step("The page keeps nothing: what its origin keeps is what the sign-in page leaves", async () => {
      const storage = await storageOf(docs);
      expect.soft(storage, "what the docs page leaves in the browser").toEqual(baseStorage);
      expect.soft(watch.cspViolations, "the CSP violations").toEqual([]);
      expect.soft(requestsElsewhere(docs, watch), "the page's requests to another origin").toEqual([]);
      expect
        .soft(
          [watch.apiFailures, watch.oldApiRequests, watch.pageErrors],
          "failed and old API requests, uncaught errors"
        )
        .toEqual([[], [], []]);
      await expectQuietConsole(docs, watch);
      return storage;
    });

  const { signedOutCalls, others, counted } =
    await test.step("Past the exit (Firefox and WebKit see what a page sends as it leaves; Chromium does not: a negative wait there)", async () => {
      const reported = watch.cspViolations.length;
      await leave(docs);
      expect.soft(watch.cspViolations.slice(reported), "the CSP violations reported after leaving").toEqual([]);
      const signedOutCalls = calls(toApi(sent, origin));
      expect
        .soft(
          signedOutCalls,
          "the API requests, from opening the page to the window's end: the shell's and the document"
        )
        .toEqual(["GET /api/v0/instance", "GET /api/v0/openapi.json"]);
      const others = elsewhere(sent, origin);
      const counted = (await webhookReceiver.received(0)).length;
      expect
        .soft({ elsewhere: others.length, counted }, `the requests to other origins (${others}), the counting server's`)
        .toEqual({ elsewhere: 0, counted: 0 });
      await context.close();
      return { signedOutCalls, others, counted };
    });

  const { signedIn, signedInCalls } =
    await test.step("② Signed in: the sidebar's help menu opens the page in a new tab", async () => {
      // The shell there refreshes the session once, as in any new tab of the app (the same sign-in); the page itself
      // fetches the document without the token.
      const tokens = await registerOnboarded(api, emailFor(testInfo));
      const slug = slugFor(testInfo);
      await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
      const home = await signedInPage(tokens);
      const signedIn = requestsOf(home.context());
      await home.goto(`/${slug}/projects`);
      await expect(home.getByRole("button", { name: "Add Project", exact: true })).toBeVisible();
      const loginId = (await recordOf(home))?.login_id;
      expect(loginId, "the sign-in's login_id").toMatch(/^[0-9a-f]{32}$/);
      await home.getByRole("button", { name: "Help", exact: true }).click();
      const [tab] = await Promise.all([
        home.context().waitForEvent("page"),
        home.getByRole("menuitem", { name: "API documentation", exact: true }).click(),
      ]);
      await expect.soft(tab, "the new tab's page").toHaveURL(addressIs(`${origin}/api-docs`));
      await expect(drawn(tab)).toBeVisible({ timeout: 30_000 });
      await leave(tab);
      // an API request comes from a frame, so from a page: the tab's, or home's
      const ofTab = toApi(signedIn, origin).filter((sentRequest) => sentRequest.frame().page() === tab);
      const fetched = ofTab.filter((sentRequest) => new URL(sentRequest.url()).pathname === "/api/v0/openapi.json");
      expect
        .soft(
          fetched.map((r) => ("authorization" in r.headers() ? "Authorization" : "none")),
          "the document's request"
        )
        .toEqual(["none"]);
      const signedInCalls = calls(ofTab);
      expect
        .soft(
          signedInCalls,
          "the tab's API requests, to the window's end: the shell's refresh and instance, the document"
        )
        .toEqual(["GET /api/v0/instance", "GET /api/v0/openapi.json", "POST /api/v0/auth/refresh"]);
      expect.soft(elsewhere(signedIn, origin), "the requests to other origins, to the window's end").toEqual([]);
      await tab.close();
      expect.soft((await recordOf(home))?.login_id, "nerve.auth's login_id once the tab is closed").toBe(loginId);
      return { signedIn, signedInCalls };
    });

  await test.step("what was measured, for the record (the docs page's chunks: M8 P3b spec §2.10)", async () => {
    const measured = {
      engine: browserName,
      chunks: { base: baseAssets, docs: docsAssets, extra, extraGzip, limit: chunkLimit },
      keyboard: { operation, webhook },
      signedOut: { apiCalls: signedOutCalls, elsewhere: others, counted, storage },
      signedIn: { apiCalls: signedInCalls, elsewhere: elsewhere(signedIn, origin) },
    };
    await testInfo.attach("K11 (page)", { contentType: "application/json", body: JSON.stringify(measured, null, 2) });
  });
});
