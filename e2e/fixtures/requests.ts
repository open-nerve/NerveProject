import { expect, type Page, type Request, type Response, type Route } from "@playwright/test";

import { deferred } from "./deferred";

// What a page sends nerve and what nerve answers it: seen as it passes, waited for, or held.

/** Resolves with nerve's answer to the request of method to path that act makes page send. */
export async function answerTo(page: Page, method: string, path: string, act: () => Promise<void>): Promise<Response> {
  const [response] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === method && new URL(res.url()).pathname === path, {
      timeout: 10_000,
    }),
    act(),
  ]);
  return response;
}

/**
 * The bodies, as JSON, of the requests of method to path (no query) that page sends from now on, in the order they
 * leave it: the array returned grows as they do. Each body is read as its request leaves page, on its way (a route):
 * the request of a response does not have the bodies the web app's client sends. The route matches path by a
 * pathname predicate, including queries, so it stops no other request, and stays for the page's life: a route removed while the page sends its next
 * request can leave that request waiting for good.
 */
export async function bodiesSentTo(
  page: Page,
  method: string,
  path: string | ((pathname: string) => boolean)
): Promise<unknown[]> {
  const bodies: unknown[] = [];
  await page.route(
    (url) => (typeof path === "string" ? url.pathname === path : path(url.pathname)),
    async (route: Route) => {
      if (route.request().method() === method) bodies.push(route.request().postDataJSON());
      await route.fallback();
    }
  );
  return bodies;
}

/**
 * Resolves with the body, as JSON, of the request of method to path (no query) that act makes page send, read as it
 * leaves page (bodiesSentTo), and nerve's answer to it.
 */
export async function sentTo(
  page: Page,
  method: string,
  path: string,
  act: () => Promise<void>
): Promise<{ body: unknown; answer: Response }> {
  const bodies = await bodiesSentTo(page, method, path);
  const answer = await answerTo(page, method, path, act);
  return { body: bodies[0], answer };
}

/**
 * Holds from page nerve's answers to the next count requests of method to path: each request reaches nerve at once,
 * and page gets the answer only when the function returned is called. Later requests pass.
 * received runs after each held answer has arrived from nerve, allowing a test to order subsequent API writes.
 */
export async function holdAnswer(
  page: Page,
  method: string,
  path: string | ((pathname: string) => boolean),
  count = 1,
  received?: () => void
): Promise<() => Promise<void>> {
  const released = deferred();
  let held = 0;
  await page.route(
    (url) => (typeof path === "string" ? url.pathname === path : path(url.pathname)),
    async (route: Route) => {
      if (held >= count || route.request().method() !== method) {
        await route.fallback();
        return;
      }
      held++;
      const response = await route.fetch();
      received?.();
      await released.promise;
      await route.fulfill({ response });
    }
  );
  return async () => released.resolve();
}

/**
 * Holds from page nerve's answer to the request of method to path that act makes page send (holdAnswer): resolves once
 * nerve has answered, so that whatever the story does next comes after it for nerve too, with the request's body
 * (bodiesSentTo), and the function that lets the answer through, which resolves with it once page has it.
 */
export async function sentHeld(
  page: Page,
  method: string,
  path: string,
  act: () => Promise<void>
): Promise<{ body: unknown; release: () => Promise<Response> }> {
  let answered = false;
  const release = await holdAnswer(page, method, path, 1, () => {
    answered = true;
  });
  // registered after the hold, so that it reads the request first, on its way to the hold
  const bodies = await bodiesSentTo(page, method, path);
  await act();
  await expect.poll(() => bodies.length, { message: `${method} ${path} sent` }).toBeGreaterThan(0);
  await expect.poll(() => answered, { message: `${method} ${path} answered by nerve` }).toBe(true);
  return { body: bodies[0], release: () => answerTo(page, method, path, release) };
}

/**
 * Holds every script page asks for from now on, until release is called: a navigation to a page whose code the app has
 * not loaded yet waits for it. requested resolves once page has asked for one, the navigation under way.
 */
export async function holdScripts(page: Page): Promise<{ requested: Promise<void>; release: () => void }> {
  const released = deferred();
  const requested = deferred();
  await page.route(
    (url) => url.pathname.endsWith(".js"),
    async (route: Route) => {
      requested.resolve();
      await released.promise;
      await route.fallback();
    }
  );
  return { requested: requested.promise, release: released.resolve };
}

/**
 * The bodies, as JSON, of the requests of method to path that page sends from now on, in their order: the array grows
 * as they leave. Chromium shows a fetch's body only while the path is routed, so there it is routed through untouched;
 * WebKit and Firefox show it to the request event, and a route there would make WebKit fetch the modules the app had
 * already imported once more and report them unused (M4 P14 review, I2).
 */
export async function bodiesSent(page: Page, browserName: string, method: string, path: string): Promise<unknown[]> {
  if (browserName === "chromium")
    await page.route(
      (url) => url.pathname === path,
      (route) => route.fallback()
    );
  const bodies: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === method && new URL(request.url()).pathname === path) bodies.push(request.postDataJSON());
  });
  return bodies;
}

/**
 * Every API request page sends from now on, as "<method> <path>" with its query, as S2 records them: the function
 * returned gives them sorted, and how many have no answer yet.
 */
export function recordApi(page: Page): () => { pending: number; requests: string[] } {
  const sent = new Map<Request, { request: string; ended: boolean }>();
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith("/api/"))
      sent.set(request, { request: `${request.method()} ${pathname}${search}`, ended: false });
  });
  const end = (request: Request) => {
    const record = sent.get(request);
    if (record) record.ended = true;
  };
  page.on("requestfinished", end);
  page.on("requestfailed", end);
  return () => ({
    pending: [...sent.values()].filter((record) => !record.ended).length,
    requests: [...sent.values()].map((record) => record.request).toSorted(),
  });
}

/**
 * Waits for the reads that recorded knows of (recordApi's) to be answered, as a story does before it moves or changes
 * nerve: all of them, or all but held, those whose answers the story holds. An answer may have the page read more, so
 * that none is out for a moment: they are answered once it has sent none between two looks, 200 ms apart.
 */
export async function readsSettled(recorded: () => { pending: number; requests: string[] }, held = 0): Promise<void> {
  let sent = -1;
  const look = () => {
    const { pending, requests } = recorded();
    const more = requests.length !== sent;
    sent = requests.length;
    return { pending, more };
  };
  await expect
    .poll(look, { message: "the reads out answered, and no more sent", intervals: [200] })
    .toEqual({ pending: held, more: false });
}

/** A write of the API that a page sent: "<method> <path>", and its body, as JSON (null for none). */
export type ApiWrite = { write: string; body: unknown };

/**
 * The writes of the API that page sends from now on, in the order they leave it (the array grows as they do), its
 * session's refreshes aside: each read as it leaves, never stopped. Chromium shows a fetch's body only to a route, so
 * there a route lets each request through; WebKit, its requests routed before the app's code loads, fetches what the
 * app preloaded anew and warns that it went unused (I2), so there, and in Firefox, nothing is routed.
 */
export async function writesSeen(page: Page, browserName: string): Promise<ApiWrite[]> {
  const writes: ApiWrite[] = [];
  if (browserName === "chromium")
    await page.route(
      (url) => url.pathname.startsWith("/api/"),
      (route) => route.fallback()
    );
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    // a visit's record is not the intake's write: H17 (page) asserts it (M7/P7 spec 2.13, R26)
    if (request.method() === "POST" && pathname === "/api/v0/me/recent-visits") return;
    if (request.method() !== "GET" && pathname.startsWith("/api/v0/") && !pathname.startsWith("/api/v0/auth/"))
      writes.push({ write: `${request.method()} ${pathname}`, body: request.postDataJSON() });
  });
  return writes;
}

/**
 * Resolves, once nerve has answered it, with the body of the write of method to path that act makes page send, as
 * writes (writesSeen's) saw it leave, and the answer's status.
 */
export async function wrote(
  page: Page,
  writes: readonly ApiWrite[],
  method: string,
  path: string,
  act: () => Promise<unknown>
): Promise<[unknown, number]> {
  const at = writes.length;
  const answer = await answerTo(page, method, path, async () => void (await act()));
  return [writes[at]?.body, answer.status()];
}

/** nerve's answer that refuses a request, a problem of status and code. */
export function problem(status: number, title: string, code: string) {
  const body = JSON.stringify({ type: "about:blank", title, status, code });
  return { status, contentType: "application/problem+json", body };
}

/** Has nerve answer the page's next read of path that it is busy; gives how the failed read is said (watchPage). */
export async function busyOnce(page: Page, path: string): Promise<string> {
  await page.route(
    (url) => url.pathname === path,
    (route) => route.fulfill(problem(503, "Service Unavailable", "server_busy")),
    { times: 1 }
  );
  return `503 GET ${path}`;
}
