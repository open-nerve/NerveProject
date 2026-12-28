import type { Locator, Page } from "@playwright/test";

// The peek view: a work item over the page that lists it. What it shows of the work item is issue-detail.ts's.

/** Where the peek opens, on every page of a workspace: empty while none is open. */
export function peekView(page: Page): Locator {
  return page.locator("#full-screen-portal");
}

/** The button that closes the peek, there while one is open. */
export function closePeekButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Close the peek view", exact: true });
}
