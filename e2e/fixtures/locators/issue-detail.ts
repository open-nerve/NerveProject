import type { Locator, Page } from "@playwright/test";

// A work item as its page and its peek show it: host is the page, or the peek (issue-peek.ts).

/** The field of the title. */
export function issueTitle(host: Page | Locator): Locator {
  return host.getByRole("textbox", { name: "Work item title", exact: true });
}

/** What holds the description of the work item of id: its editor, and the controls and messages around it. */
export function descriptionBox(host: Page | Locator, id: string): Locator {
  return host.locator(`[id="editor-container-${id}"]`);
}

/** The editor of the description of the work item of id, which the caller may change. */
export function descriptionEditor(host: Page | Locator, id: string): Locator {
  return descriptionBox(host, id).locator('[contenteditable="true"]');
}

/** The description of the work item of id, whether the caller may change it or only read it. */
export function descriptionOf(host: Page | Locator, id: string): Locator {
  return descriptionBox(host, id).locator(".ProseMirror");
}

/** The editor of a new comment on the work item of id. */
export function newCommentEditor(host: Page | Locator, id: string): Locator {
  return host.locator(`[id^="editor-container-add_comment_${id}_"] [contenteditable="true"]`);
}

/** The comment of id, in the activity. */
export function commentOf(host: Page | Locator, id: string): Locator {
  return host.locator(`[id="comment-${id}"]`);
}
