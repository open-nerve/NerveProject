// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observable, runInAction } from "mobx";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { projectOf, stateOf } from "@/store/project/fake-projects";
import { FilterAssignees } from "./assignee";
import { FilterProjects } from "./project";
import { FilterState } from "./state";

// A panel of the sub-work items' filters opened before its lists are read shows them once they are, its search
// untouched: the members and the states come from the panel, the projects from the store.

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: undefined, publicClient: undefined }));
vi.mock("@/hooks/store/store-context", () => ({ StoreContext: undefined, rootStore: undefined }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => undefined }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: undefined }) }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ getUserDetails: (id: string) => ({ id, display_name: "Bob" }) }),
}));
vi.mock("@/hooks/store/use-project-state", () => ({
  useProjectState: () => ({ getStatePercentageInGroup: () => undefined }),
}));
const web = projectOf("WEB", "w-acme");
const directory = observable({ joinedProjectIds: [] as string[] });
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({ joinedProjectIds: directory.joinedProjectIds, getProjectById: () => web }),
}));

const NONE = "common.search.no_matches_found";
const section = { appliedFilters: null, handleUpdate: () => {}, searchQuery: "" };
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  runInAction(() => (directory.joinedProjectIds = []));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it.each<{ of: string; early: ReactNode; late: ReactNode; name: string }>([
  {
    of: "assignees",
    early: <FilterAssignees {...section} memberIds={undefined} />,
    late: <FilterAssignees {...section} memberIds={["u-bob"]} />,
    name: "Bob",
  },
  {
    of: "states",
    early: <FilterState {...section} states={undefined} />,
    late: <FilterState {...section} states={[stateOf(web, "Doing", "started", 1)]} />,
    name: "Doing",
  },
  { of: "projects", early: <FilterProjects {...section} />, late: <FilterProjects {...section} />, name: web.name },
])("the $of read after the panel opened show in it", async ({ early, late, name }) => {
  await act(async () => root.render(early));
  expect(host.textContent).toContain(NONE);
  await act(async () => {
    runInAction(() => (directory.joinedProjectIds = [web.id]));
    root.render(late);
  });
  expect([host.textContent!.includes(name), host.textContent!.includes(NONE)]).toEqual([true, false]);
});
