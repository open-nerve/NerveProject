/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Page } from "@playwright/test";

/** The controls that a screen reader says by their kind alone while they have no name. */
const ROLES = [
  "button",
  "checkbox",
  "combobox",
  "link",
  "menuitem",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
] as const;

/**
 * The controls shown on page, open menus and dialogs with them, that have no name: each its role and its markup. Not the
 * editors: the description's and the comments' text has no name of its own yet.
 */
export async function unnamedControls(page: Page): Promise<string[]> {
  const found = await Promise.all(
    ROLES.map(async (role) => {
      const unnamed = await page
        .getByRole(role, { name: /^$/ })
        .evaluateAll((all) =>
          all.filter((one) => !one.matches("[contenteditable]")).map((one) => one.outerHTML.slice(0, 300))
        );
      return unnamed.map((markup) => `${role}: ${markup}`);
    })
  );
  return found.flat();
}
