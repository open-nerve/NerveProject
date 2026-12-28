import type { Locator, Page } from "@playwright/test";

// The controls of a list of work items: its display and its filters.

/** The header's button of the display: the grouping, the order, the properties shown. */
export function displayButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Display", exact: true });
}

/** The heading of the display's groupings, which opens and closes them. */
export function groupByToggle(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Group by", exact: true });
}

/** The button of the filters' row that adds a condition. */
export function addFilterButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Add filter", exact: true });
}

/** The buttons that remove a condition, one for each in the filters' row. */
export function removeFilterButtons(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Remove filter", exact: true });
}
