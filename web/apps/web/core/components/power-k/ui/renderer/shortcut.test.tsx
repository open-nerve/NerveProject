// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { ShortcutRenderer } from "./shortcut";

// A text is its key, then the values it was given.
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));

/** What the shortcuts' help says of a search, line by line: a group's title, then a row for each key of it. */
async function saysOf(searchQuery: string) {
  await draw(<ShortcutRenderer searchQuery={searchQuery} commands={[]} />);
  return [...host.querySelectorAll("h5, h4, kbd, p")].map((line) => line.textContent);
}

// P8 spec 2.3: by its key, the search its value, set apart within the sentence.
it("says that no shortcut matches the search, the search set apart in it", async () => {
  expect(await saysOf("zzz")).toEqual(["power_k.no_shortcuts_found zzz"]);
  expect(host.querySelector("p span")?.textContent).toBe("zzz");
});

// Not a command: the editor listens to it where the caret is. The list is where a user finds it.
it("has the key of the editor that leads to the buttons of a block, which the search finds as well", async () => {
  const line = [
    "power_k.group_titles.editor",
    "power_k.editor_actions.go_to_block_controls",
    expect.stringMatching(/^(?:Alt|\u2325)$/),
    "F10",
  ];
  expect(await saysOf("")).toEqual(line);
  expect(await saysOf("block")).toEqual(line);
});
