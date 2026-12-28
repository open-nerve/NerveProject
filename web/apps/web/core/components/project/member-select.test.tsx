// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Whom a project's lead or default assignee is picked from: each of its members who is not its guest (M3 design 7.6),
// whatever the list of the members, on the same page, is filtered or sorted by. The select and the stores are real.
import { act } from "react";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { profilePage } from "@/components/assets/fake-profile-page";
import { json } from "@/lib/auth/fake-nerve";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { projectMemberOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { MemberSelect } from "./member-select";

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    start: async () => {},
    state: { status: "signed-in", loginId: "member-select" },
    subscribe: () => () => {},
  },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

let tab: Awaited<ReturnType<typeof profilePage>>;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  tab = await profilePage();
  const members = ["Ann", "Bob", "Gus"].map((name) => membershipOf(name, {}, "ws"));
  const roles = [
    projectMemberOf(tab.project, "Bob", 15),
    projectMemberOf(tab.project, "Gus", 5),
    projectMemberOf(tab.project, "Ann", 20),
  ];
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/workspaces/ws/members") call.answer(json(200, { data: members }));
    else if (call.path === "/api/v0/projects/A/members") call.answer(json(200, { data: roles }));
    else tab.answer(call);
  };
  await act(async () => {
    await tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace);
    await tab.app.memberRoot.project.fetchProjectMembers(tab.project.id);
  });
});
afterEach(async () => {
  await tab.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  { list: "shows all", filters: {} },
  { list: "shows the admins", filters: { roles: ["20"] } },
  { list: "shows the guests", filters: { roles: ["5"] } },
  { list: "goes from the last name", filters: { order_by: "-display_name" as const } },
])("offers the project's members but its guest, or no one, while the page's list $list", async ({ filters }) => {
  const picked = vi.fn();
  tab.app.memberRoot.project.filters.updateFilters(tab.project.id, filters);
  await tab.render(
    <Routes location="/ws/settings/projects/A/members">
      <Route
        path="/:workspaceSlug/settings/projects/:projectId/members"
        element={<MemberSelect value={null} onChange={picked} />}
      />
    </Routes>
  );
  await act(async () => {
    tab.container.querySelector("button")!.click();
    await vi.advanceTimersByTimeAsync(20);
  });
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  // a member's is the initial of his picture, then his name
  expect(options.map((option) => option.textContent)).toEqual(["AAnn", "BBob", "none"]);
  await act(async () => {
    options[1]!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    await vi.advanceTimersByTimeAsync(20);
  });
  expect(picked).toHaveBeenCalledExactlyOnceWith("u-Bob");
});
