import type { Locator, Page } from "@playwright/test";

// The work items of a list, in every layout: a project's, a cycle's, a module's, a view's, the drafts'.

/**
 * The work item of id as a list shows it: its row, its card, its block in the calendar, its cell in the table, or its
 * row among a work item's sub-work items or relations.
 */
export function issueRow(host: Page | Locator, id: string): Locator {
  return host.locator(`[data-issue-id="${id}"]`);
}

/** The link of the work item's row (issueRow): of its name alone, it takes the presses of all of the row but its controls. */
export function issueLink(host: Page | Locator, id: string): Locator {
  return issueRow(host, id).locator("a[data-row-link]");
}

/** The wrapper that a list or a board keeps in its group for the work item of id, its content drawn or not. */
export function issueBlock(host: Page | Locator, id: string): Locator {
  return host.locator(`[id^="issue_${id}_"]`);
}

/** The header's button of a new work item, and an empty group's or day's. */
export function addIssueButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Add work item", exact: true });
}

/** The header of a group of a list: its title and its count, the buttons that close it and add to it. */
export function groupHeaders(host: Page | Locator): Locator {
  return host.locator('[class~="group/list-header"]');
}

/** The group of title of a list: its header and its rows. */
export function listGroup(page: Page, title: string): Locator {
  return groupHeaders(page)
    .filter({ has: page.getByText(title, { exact: true }) })
    .locator("../..");
}
