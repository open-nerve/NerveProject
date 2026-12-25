// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Whom the command palette's pages of people list, a work item's assignees and a module's members: the project's
// members but its guests, and whoever is on it without being one of them any more, shown chosen, whom a press then takes
// off it (the commands toggle whoever is pressed). The pages, their menu and the stores are real.
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { Command } from "cmdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StoreContext } from "@/lib/store-context";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadModule } from "@/store/planning/fake-modules";
import { loadProjectMembers, moduleOf, projectMemberOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { PowerKModuleContextBasedPages } from "../ui/pages/context-based/module/root";
import { PowerKWorkItemContextBasedPages } from "../ui/pages/context-based/work-item/root";

const M = "019a0000-0000-7000-8000-0000000000d1";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "people" } }, publicClient: {} }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws", workItem: "A-1", moduleId: M }) }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let view: ReturnType<typeof createRoot>;
const pressed = vi.fn();
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  // oxlint-disable-next-line no-extend-native -- jsdom has no scrolling, which cmdk asks of the item it selects.
  HTMLElement.prototype.scrollIntoView = vi.fn();
  pressed.mockClear();
  tab = await issueStoreTab();
  // Ann is the project's member and Gil its guest; Leo left it; no profile names u-Gone
  const profiles = ["Ann", "Gil", "Leo"].map((name) => membershipOf(name, {}, "ws"));
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, profiles);
  const members = [projectMemberOf(tab.project, "Ann"), projectMemberOf(tab.project, "Gil", 5)];
  await loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", members);
  host = document.createElement("div");
  document.body.append(host);
  view = createRoot(host);
});
afterEach(async () => {
  await act(async () => view.unmount());
  host.remove();
  tab.app.dispose();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// a row says the name beside the avatar, and marks who is chosen at its end
const name = (row: HTMLElement) => row.firstElementChild!.lastChild!.textContent;
const chosen = (row: HTMLElement) => row.lastElementChild!.querySelector("svg") !== null;

const on = ["u-Leo", "u-Gil", "u-Gone"];
const pages: { of: string; hold: () => Promise<unknown>; page: ReactElement }[] = [
  {
    of: "a work item's assignees",
    hold: async () =>
      tab.app.issue.issues.acceptRead({ ...issueDetailOf("x"), assignee_ids: on }, tab.app.issue.captureRead()),
    page: <PowerKWorkItemContextBasedPages activePage="update-work-item-assignee" handleSelection={pressed} />,
  },
  {
    of: "a module's members",
    hold: () =>
      loadModule(tab.nerve, tab.app.planning.modules, moduleOf(tab.project, "Core", { id: M, member_ids: on })),
    page: <PowerKModuleContextBasedPages activePage="update-module-member" handleSelection={pressed} />,
  },
];
it.each(pages)("lists whoever is among $of and no member of the project, chosen", async ({ hold, page }) => {
  await hold();
  await act(async () =>
    view.render(
      <StoreContext.Provider value={tab.app}>
        <Command>
          <Command.List>{page}</Command.List>
        </Command>
      </StoreContext.Provider>
    )
  );
  const rows = [...host.querySelectorAll<HTMLElement>('[role="option"]')];
  expect(rows.map((row) => [name(row), chosen(row)])).toEqual([
    ["Ann", false],
    ["Leo", true],
    ["Gil", true],
    ["—", true],
  ]);
  await act(async () => rows.forEach((row) => row.click()));
  expect(pressed.mock.calls).toEqual([["u-Ann"], ["u-Leo"], ["u-Gil"], ["u-Gone"]]);
});
