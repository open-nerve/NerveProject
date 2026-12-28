import { expect, type Locator, type Page, type Request } from "@playwright/test";

import { VISIT } from "./mounts";

/**
 * Injects an exact invalid control value through the DOM input event, before a real form submission.
 * Firefox's keyboard insertion drops NUL, so fill() would silently test a different, valid value.
 * No request or validation is mocked; the story still checks the actual refusal, focus and database.
 */
export async function inputTextIncludingControls(field: Locator, value: string): Promise<void> {
  await field.focus();
  await field.evaluate((element, text) => {
    if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLTextAreaElement))
      throw new Error("The control value requires an input or textarea");
    const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    const setValue = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (!setValue) throw new Error("The native value setter is unavailable");
    setValue.call(element, text);
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
  }, value);
  await expect(field).toHaveValue(value);
}

/** What a page did that a story checks: its API calls, and what went wrong in it. */
export interface PageWatch {
  /** Every API request, as "<method> <path>". */
  readonly apiRequests: string[];
  /** Every request, by its URL, of any origin: nerve's, or another (requestsElsewhere). */
  readonly requestUrls: string[];
  /** API requests that failed: "<status> <method> <path>", or the browser's error for one without an answer. */
  readonly apiFailures: string[];
  /** Requests to the API of an older frontend, outside /api/v0 (M2 design 3.1): M3's domains, for instance. */
  readonly oldApiRequests: string[];
  /** Uncaught exceptions and unhandled rejections. */
  readonly pageErrors: string[];
  /** Console messages of type error. */
  readonly consoleErrors: string[];
  /** Console messages of type warning. */
  readonly consoleWarnings: string[];
  /** Content-Security-Policy violations, as "<directive> <blocked URI>" (M2 design 8.3). */
  readonly cspViolations: string[];
}

function apiPath(request: Request): string | undefined {
  const { pathname } = new URL(request.url());
  return pathname.startsWith("/api/") ? pathname : undefined;
}

/**
 * Starts watching page, and every document it loads from now on: call it before the page's first
 * navigation, so that nothing the app does as it starts goes unseen.
 */
export async function watchPage(page: Page): Promise<PageWatch> {
  const watch: PageWatch = {
    apiRequests: [],
    requestUrls: [],
    apiFailures: [],
    oldApiRequests: [],
    pageErrors: [],
    consoleErrors: [],
    consoleWarnings: [],
    cspViolations: [],
  };
  page.on("request", (request) => {
    watch.requestUrls.push(request.url());
    const path = apiPath(request);
    if (path === undefined) {
      return;
    }
    watch.apiRequests.push(`${request.method()} ${path}`);
    if (!path.startsWith("/api/v0/")) {
      watch.oldApiRequests.push(`${request.method()} ${path}`);
    }
  });
  // A request nerve answered is judged by its status: Chromium also reports one failed (net::ERR_ABORTED)
  // when the page leaves the body of its answer unread, as openapi-fetch does with a 204's.
  const answered = new WeakSet<Request>();
  page.on("response", (response) => {
    answered.add(response.request());
    const path = apiPath(response.request());
    if (path !== undefined && response.status() >= 400) {
      watch.apiFailures.push(`${response.status()} ${response.request().method()} ${path}`);
    }
  });
  page.on("requestfailed", (request) => {
    const path = apiPath(request);
    // Recording a visit is fire-and-forget, the page swallowing its failures (M7/P7 spec 2.8, R11), so a transport
    // failure of it is no page failure; nerve's refusals of it (status ≥ 400) are still judged by the response above.
    if (path !== undefined && !answered.has(request) && !VISIT.includes(`${request.method()} ${path}`)) {
      watch.apiFailures.push(`${request.failure()?.errorText} ${request.method()} ${path}`);
    }
  });
  page.on("pageerror", (error) => {
    watch.pageErrors.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      watch.consoleErrors.push(message.text());
    } else if (message.type() === "warning") {
      watch.consoleWarnings.push(message.text());
    }
  });
  await page.exposeBinding("__nerveE2eCspViolation", (_source, violation: string) => {
    watch.cspViolations.push(violation);
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { __nerveE2eCspViolation: (violation: string) => void })
        .__nerveE2eCspViolation;
      report(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return watch;
}

/**
 * The requests watch saw page send to an origin other than the one it shows now: nerve serves the app and all it
 * loads, the emoji picker's data among them (M3 design 7.7), and the page's CSP allows no other (M2 design 8.3).
 */
export function requestsElsewhere(page: Page, watch: PageWatch): string[] {
  const { origin } = new URL(page.url());
  return watch.requestUrls.filter((url) => new URL(url).origin !== origin);
}

/**
 * Follows the access token page sends from now on, in the Authorization header of its requests: the function
 * returned gives the last one sent, or "" before the first.
 */
export function followAccessToken(page: Page): () => string {
  let last = "";
  page.on("request", (request) => {
    last = request.headers().authorization?.replace(/^Bearer /, "") ?? last;
  });
  return () => last;
}

/** What an element said of itself as it took the focus, which a screen reader reads then. */
export interface FocusTaken {
  readonly id: string;
  /** Its aria-invalid, null without one. */
  readonly invalid: string | null;
  /** Its description: the text of the elements its aria-describedby names, each trimmed, joined by a space. */
  readonly description: string;
}

/**
 * Records, from now on, each element of the document page shows that takes the focus, as it takes it (its focusin):
 * the function returned gives what was recorded, in order. A field a form refuses is invalid and described by its
 * message by the time it takes the focus, not only after (M3 closeout, C11-1).
 */
export async function recordFocuses(page: Page): Promise<() => Promise<FocusTaken[]>> {
  const taken = await page.evaluateHandle(() => {
    const focuses: FocusTaken[] = [];
    document.addEventListener("focusin", ({ target }) => {
      if (!(target instanceof Element)) return;
      const ids = target.getAttribute("aria-describedby")?.split(/\s+/).filter(Boolean) ?? [];
      focuses.push({
        id: target.id,
        invalid: target.getAttribute("aria-invalid"),
        description: ids.map((id) => document.getElementById(id)?.textContent?.trim() ?? "").join(" "),
      });
    });
    return focuses;
  });
  return () => taken.jsonValue();
}

/** The outline a control draws as it has the focus, and what cuts it (focusOutline). */
export interface FocusOutline {
  readonly style: string;
  /** Its width in pixels, as the browser computes it: Chromium's outline of style auto is 1px, Firefox's and WebKit's 3px. */
  readonly width: number;
  /** "viewport", and each ancestor, by its id or else its tag, that hides what overflows it where the outline crosses it. */
  readonly clippedBy: readonly string[];
}

/**
 * The focus outline of control, as the browser draws it: its style and width, and what cuts it, the outline reaching
 * its width and offset beyond the control (M3 P11 review 6, M4 C12): the viewport, and each ancestor whose overflow is
 * hidden, clipped or scrolled, on the axis the outline crosses its box by more than a pixel.
 */
export async function focusOutline(control: Locator): Promise<FocusOutline> {
  return control.evaluate((element) => {
    const style = getComputedStyle(element);
    const width = Number.parseFloat(style.outlineWidth);
    const rect = element.getBoundingClientRect();
    const inset = Number.parseFloat(style.outlineOffset) + width;
    const bounds = {
      left: rect.left - inset,
      top: rect.top - inset,
      right: rect.right + inset,
      bottom: rect.bottom + inset,
    };
    const clippedBy: string[] = [];
    if (bounds.left < 0 || bounds.top < 0 || bounds.right > window.innerWidth || bounds.bottom > window.innerHeight)
      clippedBy.push("viewport");
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const css = getComputedStyle(ancestor);
      const box = ancestor.getBoundingClientRect();
      if (
        (/(auto|scroll|hidden|clip)/.test(css.overflowX) &&
          (bounds.left < box.left - 1 || bounds.right > box.right + 1)) ||
        (/(auto|scroll|hidden|clip)/.test(css.overflowY) &&
          (bounds.top < box.top - 1 || bounds.bottom > box.bottom + 1))
      )
        clippedBy.push(ancestor.id || ancestor.tagName);
    }
    return { style: style.outlineStyle, width, clippedBy };
  });
}

/**
 * Checks that each of controls on page, reached by the keyboard, shows its focus outline whole: each in turn focused,
 * then left for the stop before it by Shift with key (tabKey) and come back to by key, as a person tabs to it; its
 * outline is drawn, of a style and at least a pixel wide (an outline of no width, as a ring drawn inside the control's
 * edge set to outline-0, is cut by nothing and shows nothing), and neither the viewport nor a box that hides what
 * overflows it cuts it (focusOutline; M3 handoff 3, the shared controls on the cycle and module pages).
 */
export async function expectOutlinesWhole(page: Page, key: string, ...controls: Locator[]): Promise<void> {
  for (const control of controls) {
    await control.focus();
    await page.keyboard.press(`Shift+${key}`);
    await page.keyboard.press(key);
    await expect(control).toBeFocused();
    const outline = await focusOutline(control);
    expect(outline.style, `the focus outline of ${control}`).not.toBe("none");
    expect(outline.width, `the width of the focus outline of ${control}`).toBeGreaterThanOrEqual(1);
    expect(outline.clippedBy, `what cuts the focus outline of ${control}`).toEqual([]);
  }
}

/** Run in a page: its navigator.clipboard.writeText rejects with a NotAllowedError, as a browser's refusal does. */
function refuseWrites(): void {
  navigator.clipboard.writeText = () => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError"));
}

/**
 * Makes the browser refuse page the clipboard, as one that has not let it write there (refuseWrites): from now on, in
 * the document page holds and in each it loads.
 */
export async function refuseClipboardWrites(page: Page): Promise<void> {
  await page.addInitScript(refuseWrites);
  await page.evaluate(refuseWrites);
}

/** What expectQuietConsole logs as an error and as a warning first, to find each heard. */
export const consoleProbe = "nerve-e2e: console probe";

/**
 * Checks that page logged no error and no warning since watch began (M2 design 9.6), such as React Router's
 * "navigate() should be called in useEffect". It logs a probe of each kind first and expects to find it,
 * so that a watch that does not hear the console cannot pass. expected names what page logs that is not
 * the app's own, in order, each named by the caller with where it comes from: the warnings of third
 * parties, and the errors the browser logs about what the story makes happen, such as its report of an
 * answer of 400 or more. Any other error or warning fails, and so does a named one that stops coming.
 */
export async function expectQuietConsole(
  page: Page,
  watch: PageWatch,
  expected: { warnings?: readonly string[]; errors?: readonly string[] } = {}
): Promise<void> {
  const probe = consoleProbe;
  await page.evaluate((text) => {
    console.error(text);
    console.warn(text);
  }, probe);
  await expect
    .poll(() => ({ errors: watch.consoleErrors, warnings: watch.consoleWarnings }))
    .toEqual({ errors: [...(expected.errors ?? []), probe], warnings: [...(expected.warnings ?? []), probe] });
}

/**
 * Checks that page's document, as it is now, holds none of emails: accounts' addresses that the page must not show its
 * viewer (a guest, say). where names the page in the failure's message.
 */
export async function expectNoAddress(page: Page, emails: readonly string[], where: string): Promise<void> {
  const html = await page.content();
  expect(
    emails.filter((email) => html.includes(email)),
    `the addresses on ${where}`
  ).toEqual([]);
}

/** What each status of an answer is called in the console's report of it. */
const STATUS_TEXTS: Record<number, string> = {
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Entity",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

/**
 * What browserName logs of answers of statuses, in order: Chromium and WebKit report each answer of 400 or more,
 * Firefox none.
 */
export function failedLoads(browserName: string, ...statuses: number[]): string[] {
  return browserName === "firefox"
    ? []
    : statuses.map(
        (status) => `Failed to load resource: the server responded with a status of ${status} (${STATUS_TEXTS[status]})`
      );
}

/**
 * What an element that a library brings in or takes away has on it meanwhile, from the moment it is in the page: Headless
 * UI's until its own transitions have ended, Base UI's until they start.
 */
const comingOrGoing = "[data-transition], [data-starting-style], [data-ending-style]";

/**
 * Waits for the transitions of what locator finds, and of what it holds, to end (a modal's enter transition). One that
 * is about to start counts too: a dialog is in the page some frames before it moves, its marks (comingOrGoing) from the
 * first. Only those that end do, not an endless animation (a spinner's), which would never; without any, it waits for
 * nothing.
 */
export async function transitionsEnded(locator: Locator): Promise<void> {
  await expect(locator).toBeAttached();
  const marked = locator.and(locator.page().locator(comingOrGoing)).or(locator.locator(comingOrGoing));
  await expect.poll(() => marked.count(), { message: "what still comes in or goes", intervals: [50] }).toBe(0);
  await locator.evaluate(async (element) => {
    const moving = () =>
      element
        .getAnimations({ subtree: true })
        .filter(
          ({ effect, playState }) => playState !== "finished" && effect?.getComputedTiming().endTime !== Infinity
        );
    // another may start as one ends
    for (let all = moving(); all.length > 0; all = moving())
      await Promise.all(
        all.map((animation) =>
          animation.finished.catch((error: unknown) => {
            // A replaced or removed transition has also ended; retain real evaluation failures.
            if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
          })
        )
      );
  });
}
