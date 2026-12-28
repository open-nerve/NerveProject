// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Whom the command palette's pages of people list, a work item's assignees and a module's members: the project's
// members but its guests, and whoever is on it without being one of them any more, shown chosen, whom a press then takes
// off it (the commands toggle whoever is pressed) for good: nerve adds such a person to nothing. So that a second press
// does not take off the next, they keep their place until the page is left. The pages, their menu and the stores are
// real.
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Command } from "cmdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StoreContext } from "@/hooks/store/store-context";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadModule } from "@/store/planning/fake-modules";
import { loadProjectMembers, moduleOf, projectMemberOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { contextOf } from "@/lib/power-k/fake-power-k";
import { PowerKModuleMembersPage } from "../ui/pages/context-based/module/pages";
import { PowerKWorkItemAssigneesPage } from "../ui/pages/context-based/work-item/pages";

const M = "019a0000-0000-7000-8000-0000000000d1";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "people" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "people" }) }));
vi.mock("@/hooks/store/store-context", async () => ({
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
const rows = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
const listed = () => rows().map((row) => [name(row), chosen(row)]);
const click = (at: number) => act(async () => rows()[at]!.click());
const show = (page: ReactNode) =>
  act(async () =>
    view.render(
      <StoreContext.Provider value={tab.app}>
        <Command>
          <Command.List>{page}</Command.List>
        </Command>
      </StoreContext.Provider>
    )
  );
/** Reads the project's members: Ann, and Gil, its guest. */
const readMembers = () =>
  loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", [
    projectMemberOf(tab.project, "Ann"),
    projectMemberOf(tab.project, "Gil", 5),
  ]);

/** Each page, and what makes nerve's answer say who is on its work item or module. */
const pages = [
  {
    of: "a work item's assignees",
    hold: async (assignee_ids: string[], updated_at = "2026-11-01T00:00:00Z") =>
      tab.app.issue.issues.acceptRead({ ...issueDetailOf("x"), assignee_ids, updated_at }, tab.app.issue.captureRead()),
    page: <PowerKWorkItemAssigneesPage context={contextOf()} handleSelect={pressed} />,
  },
  {
    of: "a module's members",
    hold: async (member_ids: string[], updated_at = "2026-11-01T00:00:00Z") => {
      const module = moduleOf(tab.project, "Core", { id: M, member_ids, updated_at });
      await loadModule(tab.nerve, tab.app.planning.modules, module);
    },
    page: <PowerKModuleMembersPage context={contextOf()} handleSelect={pressed} />,
  },
];
const on = ["u-Leo", "u-Gil", "u-Gone"];
it.each(pages)("lists whoever is among $of and no member of the project, chosen", async ({ hold, page }) => {
  await readMembers();
  await hold(on);
  await show(page);
  expect(listed()).toEqual([
    ["Ann", false],
    ["Leo", true],
    ["Gil", true],
    ["—", true],
  ]);
  await act(async () => rows().forEach((row) => row.click()));
  expect(pressed.mock.calls).toEqual([["u-Ann"], ["u-Leo"], ["u-Gil"], ["u-Gone"]]);
});

it.each(pages)(
  "keeps whoever was taken off $of in their place, not to be pressed, until the page is left",
  async ({ hold, page }) => {
    await readMembers();
    await hold(on);
    await show(page);
    await click(1);
    await act(() => hold(["u-Gil", "u-Gone"], "2026-11-02T00:00:00Z"));
    await click(3);
    await act(() => hold(["u-Gil"], "2026-11-03T00:00:00Z"));
    expect(listed()).toEqual([
      ["Ann", false],
      ["Leo", false],
      ["Gil", true],
      ["—", false],
    ]);
    expect(rows().map((row) => row.getAttribute("aria-disabled"))).toEqual(["false", "true", "false", "true"]);
    await click(1);
    await click(3);
    expect(pressed.mock.calls).toEqual([["u-Leo"], ["u-Gone"]]);

    await show(null);
    await show(page);
    expect(listed()).toEqual([
      ["Ann", false],
      ["Gil", true],
    ]);
  }
);

it.each(pages)("lists no one of $of while the project's members are not read", async ({ hold, page }) => {
  await hold(on);
  await show(page);
  expect(listed()).toEqual([]);
  await act(readMembers);
  expect(listed()).toHaveLength(4);
});
