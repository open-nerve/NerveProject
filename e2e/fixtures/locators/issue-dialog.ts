import type { Locator, Page } from "@playwright/test";

// The dialog that makes a work item, and those like it: a draft's, a copy's, an edit's, a cycle's, a module's.

/** The dialog of a new work item. */
export function newIssueDialog(page: Page): Locator {
  return page.getByRole("dialog", { name: "Create new work item", exact: true });
}

/** The field of the title of what a dialog makes or changes: a work item, a draft, a cycle, a module, a view. */
export function titleField(host: Page | Locator): Locator {
  return host.getByRole("textbox", { name: "Title", exact: true });
}

/** The editor of the description in the dialog of a work item or a draft. */
export function dialogDescription(host: Page | Locator): Locator {
  return host.locator('[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]');
}
