// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The filters of the projects' page in its two headers, a wide screen's and a narrow one's: a pick in either menu does
// the same to the page's filters (the store's toggleFilter, whose rules are project_filter.store.test.ts's). The menus
// and the stores are real.
import { act } from "react";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { profilePage } from "@/components/assets/fake-profile-page";
import { ProjectsListMobileHeader } from "@/components/projects/mobile-header";
import type { RootStore } from "@/store/root.store";
import HeaderFilters from "./filters";

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: {
    start: async () => {},
    state: { status: "signed-in", loginId: "project-filters" },
    subscribe: () => () => {},
  },
  publicClient: {},
}));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

let tab: Awaited<ReturnType<typeof profilePage>>;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  tab = await profilePage();
  await act(async () => tab.app.router.setQuery({ workspaceSlug: "ws" }));
});
afterEach(async () => {
  await tab.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const press = async (name: string) => {
  await tab.click(name);
  await act(async () => vi.advanceTimersByTimeAsync(20));
};

it.each([
  { header: "a wide screen's", Header: HeaderFilters },
  { header: "a narrow screen's", Header: ProjectsListMobileHeader },
])("$header menu takes one time of creation in place of another, and an access beside another", async ({ Header }) => {
  await tab.render(
    <Routes location="/ws/projects">
      <Route path="/:workspaceSlug/projects" element={<Header />} />
    </Routes>
  );
  const filters = () => tab.app.projectRoot.projectFilter.currentWorkspaceFilters;
  await press("common.filters");
  await press("common.today");
  await press("workspace_projects.created_at_filter.yesterday");
  expect(filters()).toEqual({ created_at: ["yesterday;custom;custom"] });
  await press("workspace_projects.created_at_filter.yesterday");
  await press("workspace_projects.network.private.title");
  await press("workspace_projects.network.public.title");
  expect(filters()).toEqual({ created_at: [], access: ["0", "2"] });
});
