// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observable, runInAction } from "mobx";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { PowerKStore } from "@/store/power-k.store";
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
import { ProjectsAppPowerKProvider } from "./projects-app-provider";

// The commands of a page as its hosts have them: the open palette and the open list of shortcuts follow a command that
// comes late (its project read only now) and a permission that changes, and what changes none of them registers none.

/**
 * What the commands' hooks read of the stores: the commands there are, each run by its first letter, and whether the
 * caller may run "guarded".
 */
const page = vi.hoisted(() => ({ ids: [] as string[], may: { run: false }, reads: 0 }));
const { powerK, route } = vi.hoisted(() => ({
  powerK: { current: undefined as unknown as PowerKStore },
  route: { params: { workspaceSlug: "ws" }, navigate: () => {} },
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("react-router", () => ({ useParams: () => route.params, useNavigate: () => route.navigate }));
vi.mock("@/hooks/store/use-power-k", () => ({ usePowerK: () => powerK.current }));
vi.mock("@/hooks/store/use-issue-detail", () => ({ useIssueDetail: () => ({ issue: {} }) }));
vi.mock("@/components/modals/project-level", () => ({ ProjectLevelModals: () => null }));
vi.mock("@/components/modals/work-item-level", () => ({ WorkItemLevelModals: () => null }));
vi.mock("@/components/modals/workspace-level", () => ({ WorkspaceLevelModals: () => null }));
vi.mock("./ui/modal/footer", () => ({ PowerKModalFooter: () => null }));
vi.mock("./ui/modal/header", () => ({ PowerKModalHeader: () => null }));
vi.mock("./ui/modal/search-menu", () => ({ PowerKModalSearchMenu: () => null }));
vi.mock("./ui/pages/context-based", () => ({ PowerKContextBasedPagesList: () => null, CONTEXT_ENTITY_MAP: {} }));
vi.mock("./ui/pages/open-entity/root", () => ({ PowerKOpenEntityPages: () => null }));
vi.mock("./ui/pages/preferences", () => ({ PowerKAccountPreferencesPages: () => null }));
vi.mock("@nerve/ui", () => ({
  EModalPosition: {},
  EModalWidth: {},
  ModalCore: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => (isOpen ? children : null),
  ModalTitle: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("./config/commands", () => ({
  useProjectsAppPowerKCommands: (): TPowerKCommandConfig[] => {
    page.reads++;
    return page.ids.map((id) => ({
      id,
      i18n_title: id,
      group: "miscellaneous",
      type: "action",
      action: () => {},
      shortcut: id[0],
      closeOnSelect: true,
      isVisible: () => id !== "guarded" || page.may.run,
      isEnabled: () => true,
    }));
  },
}));

let host: HTMLDivElement, root: Root;
const palette = () => [...host.querySelectorAll("[cmdk-item]")].map((item) => item.firstChild!.textContent);
const shortcuts = () => [...host.querySelectorAll("h4")].map((title) => title.textContent);
const change = (make: () => void) => act(async () => runInAction(make));
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  // oxlint-disable-next-line no-extend-native -- jsdom lacks scrolling, which cmdk asks for
  HTMLElement.prototype.scrollIntoView = () => {};
  Object.assign(page, { ids: observable.array(["first", "guarded"]), may: observable({ run: false }), reads: 0 });
  powerK.current = new PowerKStore();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<ProjectsAppPowerKProvider />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("the open palette shows a command that comes late, and none that is gone", async () => {
  await change(() => powerK.current.togglePowerKModal(true));
  expect(palette()).toEqual(["first"]);
  await change(() => void page.ids.push("late"));
  expect(palette()).toEqual(["first", "late"]);
  await change(() => void page.ids.splice(0, 1));
  expect(palette()).toEqual(["late"]);
});

it("the open palette follows the caller's permission", async () => {
  await change(() => powerK.current.togglePowerKModal(true));
  await change(() => (page.may.run = true));
  expect(palette()).toEqual(["first", "guarded"]);
  await change(() => (page.may.run = false));
  expect(palette()).toEqual(["first"]);
});

it("the open list of shortcuts shows a command that comes late", async () => {
  await change(() => powerK.current.toggleShortcutsListModal(true));
  expect(shortcuts()).toEqual(["first", "guarded"]);
  await change(() => void page.ids.push("late"));
  expect(shortcuts()).toEqual(["first", "guarded", "late"]);
});

it("the palette's own changes register no command anew", async () => {
  const registered = powerK.current.commandRegistry.getAllCommandsWithShortcuts();
  const { reads } = page;
  await change(() => powerK.current.togglePowerKModal(true));
  await change(() => powerK.current.setActivePage("open-project"));
  await change(() => powerK.current.togglePowerKModal(false));
  expect(page.reads).toBe(reads);
  const now = powerK.current.commandRegistry.getAllCommandsWithShortcuts();
  expect(now.map((command, index) => command === registered[index])).toEqual([true, true]);
});

it("says at once that two commands offered together have the same keys, and nothing of one not offered", async () => {
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => said.mockRestore());
  await change(() => void page.ids.push("great"));
  expect(said).not.toHaveBeenCalled();
  await change(() => (page.may.run = true));
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("g: guarded, great"));
});
