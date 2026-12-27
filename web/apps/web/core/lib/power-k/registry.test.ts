/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { PowerKCommandRegistry } from "./registry";
import type { TPowerKCommandConfig, TPowerKContext } from "./types";

const context: TPowerKContext = {
  params: {},
  activeCommand: null,
  activeContext: null,
  shouldShowContextBasedActions: true,
  setShouldShowContextBasedActions: () => {},
  navigate: () => {},
  closePalette: () => {},
  setActiveCommand: () => {},
  setActivePage: () => {},
};
const command = (
  id: string,
  fields: Partial<Pick<TPowerKCommandConfig, "shortcut" | "keySequence" | "modifierShortcut" | "isVisible">>
): TPowerKCommandConfig => ({
  id,
  i18n_title: id,
  group: "general",
  type: "action",
  action: () => {},
  closeOnSelect: true,
  isVisible: () => true,
  isEnabled: () => true,
  ...fields,
});

it("names the keys that several commands offered at once have, which run the first of them", () => {
  const registry = new PowerKCommandRegistry();
  const search = command("search", { shortcut: "s" });
  registry.register([
    search,
    command("settings", { keySequence: "gs" }),
    command("sidebar", { modifierShortcut: "cmd+b" }),
    command("state", { shortcut: "S" }),
    command("status", { keySequence: "gs" }),
    command("bold", { modifierShortcut: "cmd+b" }),
    // the same keys in another way are other keys, and a command not offered has none
    command("save", { modifierShortcut: "s" }),
    command("hidden", { shortcut: "s", isVisible: () => false }),
  ]);
  expect(registry.getSharedKeys(context)).toEqual(["s: search, state", "gs: settings, status", "cmd+b: sidebar, bold"]);
  // the very command registered, no copy of it
  expect(registry.findByShortcut(context, "s")).toBe(search);
  expect(registry.findByKeySequence(context, "gs")?.id).toBe("settings");
  expect(registry.findByModifierShortcut(context, "cmd+b")?.id).toBe("sidebar");
});
