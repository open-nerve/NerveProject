/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ShortcutRenderer } from "./shortcut";

// The shortcuts' help with no shortcut of the search (P8 spec 2.3) says so by its key, the search its value, set apart
// within the sentence. A text is its key, then the values it was given.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

it("says by its key that no shortcut matches the search, the search its value", () => {
  const markup = renderToStaticMarkup(<ShortcutRenderer searchQuery="zzz" commands={[]} />);
  expect(markup.replace(/<[^>]*>/g, "")).toBe("power_k.no_shortcuts_found zzz");
  expect(markup).toContain('<span class="font-semibold italic">zzz</span>');
});

// Not a command: the editor listens to it where the caret is. The list is where a user finds it.
it("has the key of the editor that leads to the buttons of a block, which the search finds as well", () => {
  const textOf = (searchQuery: string) =>
    renderToStaticMarkup(<ShortcutRenderer searchQuery={searchQuery} commands={[]} />).replace(/<[^>]*>/g, " ");
  const line = /power_k\.group_titles\.editor .*power_k\.editor_actions\.go_to_block_controls .*(?:Alt|\u2325) .*F10/;
  expect(textOf("")).toMatch(line);
  expect(textOf("block")).toMatch(line);
  expect(textOf("zzz")).not.toContain("editor");
});
