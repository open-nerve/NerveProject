// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { KeySequenceBadge, ShortcutBadge } from "./command-item-shortcut-badge";

// A command's shortcut, in the palette and in the shortcuts' help: one key cap for each key it is pressed by, by the
// symbols of a Mac's keys or by the names other keyboards print on theirs; and a sequence, one key after another.

afterEach(() => vi.restoreAllMocks());

/** The key caps of a shortcut as the browser of a platform shows them, in order. */
function capsOf(shortcut: string, platform: string) {
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
  const badge = document.createElement("div");
  badge.innerHTML = renderToStaticMarkup(<ShortcutBadge shortcut={shortcut} />);
  return [...badge.querySelectorAll("kbd")].map((cap) => cap.textContent);
}

it.each([
  ["c", ["C"], ["C"]],
  ["cmd+b", ["Ctrl", "B"], ["⌘", "B"]],
  ["shift+f", ["Shift", "F"], ["⇧", "F"]],
  ["cmd+shift+,", ["Ctrl", "Shift", ","], ["⌘", "⇧", ","]],
  ["cmd+backspace", ["Ctrl", "⌫"], ["⌘", "⌫"]],
])("shows %s as a key cap for each of its keys", (shortcut, elsewhere, onMac) => {
  expect(capsOf(shortcut, "Win32")).toEqual(elsewhere);
  expect(capsOf(shortcut, "Linux x86_64")).toEqual(elsewhere);
  expect(capsOf(shortcut, "MacIntel")).toEqual(onMac);
});

it.each([
  ["gh", "Gpower_k.thenH"],
  ["gg", "Gpower_k.thenG"],
])("shows the sequence %s as its keys, one after another", (sequence, shown) => {
  const badge = document.createElement("div");
  badge.innerHTML = renderToStaticMarkup(<KeySequenceBadge sequence={sequence} />);
  expect(badge.textContent).toBe(shown);
});
