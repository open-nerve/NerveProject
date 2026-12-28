/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, expect, it } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { RootStore } from "@/store/root.store";
import { StoreContext } from "./store-context";
import { useIssues, type TStoreIssues } from "./use-issues";

// Where a page of each kind finds its work items and its preferences: its own, no other page's.

const app = new RootStore(new FakeNerve().client());
afterAll(() => app.dispose());

/** The stores a page of kind reads. */
function storesOn<T extends EIssuesStoreType>(kind: T): TStoreIssues[T] {
  let read: TStoreIssues[T] | undefined;
  function Page() {
    read = useIssues(kind);
    return null;
  }
  renderToStaticMarkup(
    <StoreContext.Provider value={app}>
      <Page />
    </StoreContext.Provider>
  );
  return read!;
}

it.each<{ page: string; kind: EIssuesStoreType; list: unknown; preferences: unknown }>([
  {
    page: "no page's",
    kind: EIssuesStoreType.DEFAULT,
    list: app.issue.projectIssues,
    preferences: app.issue.projectIssuesFilter,
  },
  {
    page: "a project's page's",
    kind: EIssuesStoreType.PROJECT,
    list: app.issue.projectIssues,
    preferences: app.issue.projectIssuesFilter,
  },
  {
    page: "a profile's page's",
    kind: EIssuesStoreType.PROFILE,
    list: app.issue.profileIssues,
    preferences: app.issue.profileIssuesFilter,
  },
  {
    page: "the archive's page's",
    kind: EIssuesStoreType.ARCHIVED,
    list: app.issue.archivedIssues,
    preferences: app.issue.archivedIssuesFilter,
  },
  {
    page: "a cycle's page's",
    kind: EIssuesStoreType.CYCLE,
    list: app.issue.cycleIssues,
    preferences: app.issue.cycleIssuesFilter,
  },
  {
    page: "a module's page's",
    kind: EIssuesStoreType.MODULE,
    list: app.issue.moduleIssues,
    preferences: app.issue.moduleIssuesFilter,
  },
  {
    page: "a project's view's page's",
    kind: EIssuesStoreType.PROJECT_VIEW,
    list: app.issue.projectViewIssues,
    preferences: app.issue.projectViewIssuesFilter,
  },
  {
    page: "a workspace's view's page's",
    kind: EIssuesStoreType.GLOBAL,
    list: app.issue.globalIssues,
    preferences: app.issue.globalIssuesFilter,
  },
])("gives $page list and preferences, and no other's", ({ kind, list, preferences }) => {
  const stores = storesOn(kind);
  expect(stores.issues).toBe(list);
  expect(stores.issuesFilter).toBe(preferences);
});
