import type { Locator, Page } from "@playwright/test";

// The editor of rich text, whatever it edits: a description, a comment, a draft.

/** The text that may be edited within host: a dialog, a comment, a description that has one editor. */
export function editable(host: Page | Locator): Locator {
  return host.locator('[contenteditable="true"]');
}

/** The images in the text within host. */
export function editorImages(host: Page | Locator): Locator {
  return host.locator("img.image-component");
}
