// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { HelpMenuRoot } from "./root";

// The sidebar's help menu (M8 P3b spec §2.9): right after "Documentation", an item "API documentation" opens the API
// documentation page, /api-docs, in a new tab, as "Documentation" opens the repository: window.open with "_blank" and
// "noopener,noreferrer", so the page gets no handle on the tab that opened it. The item's name is the locale's own
// text (the real @nerve/i18n), in both languages; the menu is the real one, opened by its button's Enter. React warns
// that a <button> is nested in a <button>: the menu's trigger, M3-17, left as it is in M8 (M8 design :296). Right after
// "API documentation" (M8 P7c spec §2.8), "Source code" opens GET /instance's source_url, the source of the running
// build (AGPL-3.0 section 13), in a new tab the same way; until the instance's information has come, the menu has no
// such item.

vi.mock("@/hooks/store/use-power-k", () => ({ usePowerK: () => ({ toggleShortcutsListModal: () => {} }) }));
// the menu's last line, the instance's version (M8 P7a spec §2.4), and its "Source code" (M8 P7c spec §2.8) read the
// instance store: its config, which a test may empty
const instance = vi.hoisted(() => ({
  config: undefined as { version: string; commit: string; source_url: string } | undefined,
}));
vi.mock("@/hooks/store/use-instance", () => ({ useInstance: () => instance }));
/** GET /instance's answer: a deployer's own source, a template without {commit} (M8 P7c spec R2), not REPOSITORY_URL. */
const configured = { version: "0.1.0", commit: "unknown", source_url: "https://git.example.com/acme/nerve" };

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeAll(async () => {
  await initPromise;
});
beforeEach(() => {
  instance.config = configured;
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  // Headless UI's menu watches its button's place, which jsdom cannot measure
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The menu, rendered and opened by its button's Enter: its items. */
async function openedItems() {
  vi.useFakeTimers();
  await act(async () =>
    root.render(
      <MemoryRouter>
        <HelpMenuRoot />
      </MemoryRouter>
    )
  );
  const button = host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  await act(async () => {
    button.focus();
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  // the menu's transition
  await act(async () => vi.advanceTimersByTimeAsync(200));
  return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
}

it.each([
  ["en", "Documentation", "API documentation"],
  ["zh-CN", "文档", "API 文档"],
] as const)(
  "in %s, has the item %s then %s, which opens /api-docs in a new tab, without a handle on this one",
  async (language, documentation, apiDocumentation) => {
    await setLanguage(language);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const items = await openedItems();
    const names = items.map((item) => item.textContent);
    expect(names.indexOf(documentation)).toBeGreaterThanOrEqual(0);
    expect(names[names.indexOf(documentation) + 1]).toBe(apiDocumentation);
    await act(async () => items[names.indexOf(apiDocumentation)]!.click());
    expect(open.mock.calls).toEqual([["/api-docs", "_blank", "noopener,noreferrer"]]);
  }
);

it.each([
  ["en", "API documentation", "Source code"],
  ["zh-CN", "API 文档", "源代码"],
] as const)(
  "in %s, has the item %s then %s, which opens the instance's source_url in a new tab, without a handle on this one",
  async (language, apiDocumentation, sourceCode) => {
    await setLanguage(language);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const items = await openedItems();
    const names = items.map((item) => item.textContent);
    expect(names.indexOf(apiDocumentation)).toBeGreaterThanOrEqual(0);
    expect(names[names.indexOf(apiDocumentation) + 1]).toBe(sourceCode);
    await act(async () => items[names.indexOf(sourceCode)]!.click());
    expect(open.mock.calls).toEqual([[configured.source_url, "_blank", "noopener,noreferrer"]]);
  }
);

it("has no item Source code until the instance's information has come", async () => {
  await setLanguage("en");
  instance.config = undefined;
  const names = (await openedItems()).map((item) => item.textContent);
  expect(names).toContain("API documentation");
  expect(names).not.toContain("Source code");
});
