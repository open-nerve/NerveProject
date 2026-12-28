// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Command } from "cmdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModalCore } from "@nerve/ui";
import { draw, find, settle } from "@/lib/fake-dom";
import { contextOf } from "@/lib/power-k/fake-power-k";
import { PowerKModalHeader } from "./header";

// The palette opens on its search, so that a command is typed at once, on a page with commands of its own too: what
// takes them away comes before the search. On a device whose pointer is a finger as well, where a dialog keeps the focus.

vi.mock("@/components/power-k/hooks/use-context-indicator", () => ({ useContextIndicator: () => "WEB-1" }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  { page: "", pointer: "fine" },
  { page: "WEB-1", pointer: "fine" },
  { page: "WEB-1", pointer: "coarse" },
])("opens on its search, the page's own commands offered: $page, the pointer $pointer", async ({ page, pointer }) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === `(pointer: ${pointer})`,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const context = contextOf({ activeContext: page ? "work-item" : null, shouldShowContextBasedActions: !!page });
  await draw(
    <ModalCore isOpen handleClose={() => undefined}>
      <Command>
        <PowerKModalHeader context={context} isOpen searchTerm="" onSearchChange={() => undefined} />
      </Command>
    </ModalCore>
  );
  await settle(500);
  expect(find("button", "power_k.clear_context") !== undefined).toBe(!!page);
  expect(document.activeElement).toBe(document.querySelector("input"));
});
