/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A module's page reads its own preferences by the route's module (P6b spec 2.6): neither the router store's module nor
// the cycle page's or the project page's preferences.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EIssuesStoreType, type IIssueFilters } from "@nerve/types";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { RootStore } from "@/store/root.store";
import { StoreContext } from "./store-context";
import { usePageIssueFilters } from "./use-page-issue-filters";

/** The preferences of a page, told apart by whose they are. */
const of = (whose: string) => ({ whose }) as unknown as IIssueFilters;
let app: RootStore;
beforeEach(() => {
  app = new RootStore(new FakeNerve().client());
  app.router.setQuery({ workspaceSlug: "ws", projectId: "A", moduleId: "router-module", cycleId: "router-module" });
  vi.spyOn(app.issue.projectIssuesFilter, "getIssueFilters").mockReturnValue(of("the project"));
  vi.spyOn(app.issue.cycleIssuesFilter, "getIssueFilters").mockImplementation((id) => of(`cycle ${id}`));
  vi.spyOn(app.issue.moduleIssuesFilter, "getIssueFilters").mockImplementation((id) => of(`module ${id}`));
});
afterEach(() => app.dispose());

/** What the page at an address of a module reads. */
function readAt(address: string) {
  let read: IIssueFilters | undefined;
  function Page() {
    read = usePageIssueFilters(EIssuesStoreType.MODULE);
    return null;
  }
  renderToStaticMarkup(
    <StoreContext.Provider value={app}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/:workspaceSlug/projects/:projectId/modules/:moduleId?" element={<Page />} />
        </Routes>
      </MemoryRouter>
    </StoreContext.Provider>
  );
  return read;
}

it("reads the route module's own preferences on its page", () => {
  expect(readAt("/ws/projects/A/modules/M1")).toEqual(of("module M1"));
  expect(readAt("/ws/projects/A/modules/M2")).toEqual(of("module M2"));
});

it("reads none before the route names a module", () => {
  expect(readAt("/ws/projects/A/modules")).toBeUndefined();
});
