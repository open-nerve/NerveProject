/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { useIssues } from "./use-issues";

const store = vi.hoisted(() => ({
  issue: {
    projectIssues: { marker: "project" },
    projectIssuesFilter: {},
    profileIssues: { marker: "profile" },
    profileIssuesFilter: {},
    archivedIssues: { marker: "archived" },
    archivedIssuesFilter: {},
    cycleIssues: { marker: "cycle" },
    cycleIssuesFilter: { marker: "cycle preferences" },
    moduleIssues: { marker: "module" },
    moduleIssuesFilter: { marker: "module preferences" },
    projectViewIssues: { marker: "project's view" },
    projectViewIssuesFilter: { marker: "project's view preferences" },
    globalIssues: { marker: "workspace's view" },
    globalIssuesFilter: { marker: "workspace's view preferences" },
    workspaceDraftIssues: { marker: "draft" },
  },
}));
vi.mock("react", () => ({ useContext: () => store }));
vi.mock("@/hooks/store/store-context", () => ({ StoreContext: {} }));

describe("issue store selection", () => {
  it("keeps default, project, profile, archived and workspace draft selection", () => {
    expect(useIssues(EIssuesStoreType.DEFAULT).issues).toEqual(store.issue.projectIssues);
    expect(useIssues(EIssuesStoreType.PROJECT).issues).toEqual(store.issue.projectIssues);
    expect(useIssues(EIssuesStoreType.PROFILE).issues).toEqual(store.issue.profileIssues);
    expect(useIssues(EIssuesStoreType.ARCHIVED).issues).toEqual(store.issue.archivedIssues);
    expect(useIssues(EIssuesStoreType.WORKSPACE_DRAFT).issues).toEqual(store.issue.workspaceDraftIssues);
    expect(useIssues(EIssuesStoreType.WORKSPACE_DRAFT)).not.toHaveProperty("issuesFilter");
  });
  it("selects the cycle page's own list and preferences, not the project page's", () => {
    const cycle = useIssues(EIssuesStoreType.CYCLE);
    expect(cycle.issues).toEqual(store.issue.cycleIssues);
    expect(cycle.issuesFilter).toEqual(store.issue.cycleIssuesFilter);
  });
  it("selects the module page's own list and preferences, not the project page's or the cycle page's", () => {
    const module = useIssues(EIssuesStoreType.MODULE);
    expect(module.issues).toEqual(store.issue.moduleIssues);
    expect(module.issuesFilter).toEqual(store.issue.moduleIssuesFilter);
  });
  it("selects a project's view's and a workspace's view's page's own list and preferences", () => {
    const view = useIssues(EIssuesStoreType.PROJECT_VIEW);
    expect(view.issues).toEqual(store.issue.projectViewIssues);
    expect(view.issuesFilter).toEqual(store.issue.projectViewIssuesFilter);
    const global = useIssues(EIssuesStoreType.GLOBAL);
    expect(global.issues).toEqual(store.issue.globalIssues);
    expect(global.issuesFilter).toEqual(store.issue.globalIssuesFilter);
  });
});
