import type { Locator, Page } from "@playwright/test";

// The words that the app's dialogs, menus and failures share. Each is looked for within host: the page, or the dialog
// or the row that a story means.

/** The button that leaves what a dialog or a form asks, undone. */
export function cancelButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Cancel", exact: true });
}

/** The button that deletes: a confirmation's, or a control's own. */
export function deleteButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Delete", exact: true });
}

/** The entry of an open menu that deletes. */
export function deleteItem(host: Page | Locator): Locator {
  return host.getByRole("menuitem", { name: "Delete", exact: true });
}

/** The button that saves a form. */
export function saveButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Save", exact: true });
}

/** The button of a failure that asks nerve again. */
export function retryButton(host: Page | Locator): Locator {
  return host.getByRole("button", { name: "Retry", exact: true });
}

/** The button of the days label names, within a page or a part of it, whatever days it says after that. */
export function datesButton(within: Page | Locator, label = "Date range"): Locator {
  return within.getByRole("button", { name: new RegExp(`^${label}(?::|$)`) });
}
