import { expect, type Locator, type Page } from "@playwright/test";

import { workspaceMenuOf } from "./locators/workspace-menu";

// The address a page is at, as the browser says it, and moves to another as a link of the app makes them.

/**
 * Whether the address of a page is path, with its query and its hash, on the page's own origin unless path names
 * another; or matches it, given a pattern. For toHaveURL, which asks a function with the address the browser reports,
 * however busy the page is; given a string or a pattern it reads the address inside the page, so that a page busy
 * drawing a hundred rows right after it moved answers too late on a slow machine.
 */
export function addressIs(path: string | RegExp): (url: URL) => boolean {
  return (url) => (typeof path === "string" ? url.href === new URL(path, url.origin).href : path.test(url.href));
}

/** Waits until page is at path (addressIs), which it goes to by itself. */
export async function expectArrival(page: Page, path: string | RegExp, message = "the page's address"): Promise<void> {
  await expect(page, `${message}: ${path}`).toHaveURL(addressIs(path));
}

/**
 * Moves page to path as a link of the app would, without a load: React Router follows the history's popstate. A
 * story's stand-in for a link the app does not have yet.
 *
 * The router moves the address before it commits the page of path: until then the page left stays on screen, its
 * controls with it, and what a story does next may land on them (W11, twice on CI). So this resolves once page shows
 * landed, what the page of path shows and the page left does not, which is checked before the move. Where no one
 * element tells the two apart, such as a field both pages have, landed is a check of its own.
 *
 * A page just loaded may not run the app yet, and a popstate that nobody hears is lost: the move waits for the page
 * left to have its main region, which only the app draws; found by its tag, as a dialog open over it hides its role.
 */
export async function moveWithinApp(
  page: Page,
  path: string,
  landed: Locator | (() => Promise<unknown>)
): Promise<void> {
  if (typeof landed !== "function")
    expect(await landed.isVisible(), `the page left shows ${landed}, given as what tells ${path} apart`).toBe(false);
  await expect(page.locator("main").first(), "the page left, drawn by the app").toBeAttached();
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await (typeof landed === "function" ? landed() : expect(landed, `landed on ${path}`).toBeVisible());
}

/** Moves page to path, a page of the workspace of name, from one of another workspace (moveWithinApp). */
export async function moveToWorkspace(page: Page, name: string, path: string): Promise<void> {
  await moveWithinApp(page, path, workspaceMenuOf(page, name));
}
