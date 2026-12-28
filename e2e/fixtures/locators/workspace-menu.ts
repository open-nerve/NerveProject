import type { Locator, Page } from "@playwright/test";

// The frame around a workspace's pages: its menu, in the top navigation, and the sidebar.

/** The button that opens the workspace menu: the account's workspaces, a new one, leaving this one, signing out. */
export function workspaceMenuButton(page: Page): Locator {
  return page.getByRole("button", { name: "Open workspace switcher", exact: true });
}

/**
 * That button, once page shows a page of the workspace of name. The pages of two workspaces have the same controls,
 * keyed by their workspace: the button is one of them, and names the workspace whose they are.
 */
export function workspaceMenuOf(page: Page, name: string): Locator {
  return workspaceMenuButton(page).filter({ has: page.getByText(name, { exact: true }) });
}

/** The sidebar of the workspace's pages. */
export function mainSidebar(page: Page): Locator {
  return page.getByRole("complementary", { name: "Main sidebar", exact: true });
}
