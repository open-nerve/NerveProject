// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Every page of a list of work items, once nerve refuses the list it shows: it says why in the rows' place, with no
// retry, and still asks for the list as SWR has it, so that the rows are back once nerve gives them again; and the
// next page of its kind asks for its own list, and shows it. The pages, their frame and layouts, SWR (one cache for the
// tab, as the app's), the stores and HTTP are real; nerve's lists are of one work item each, named by its page.
import { act, useEffect, type ComponentType } from "react";
import { MemoryRouter, Route, Routes, useMatch, useNavigate, useParams, type NavigateFunction } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EIssuesStoreType, type TProfileViews } from "@nerve/types";
import ProjectViewPage from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(detail)/[viewId]/page";
import WorkspaceViewPage from "@/app/(all)/[workspaceSlug]/(projects)/workspace-views/(detail)/[globalViewId]/page";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { ProfileIssuesPage } from "@/components/profile/profile-issues";
import { ViewActionsHost } from "@/components/views/actions-host";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { backOnline, settle } from "@/lib/fake-dom";
import { issueOf, issuePageOf } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { loadCycle } from "@/store/planning/fake-cycles";
import { loadModule } from "@/store/planning/fake-modules";
import { cycleOf, loadProjects, moduleOf, preferencesOf, projectOf } from "@/store/project/fake-projects";
import { seedAccount } from "@/store/user/fake-account";
import { ME, viewOf, workspaceViewOf } from "@/store/views/fake-views";
import { ArchivedIssueLayoutRoot } from "./archived-issue-layout-root";
import { PlanningPageLayoutRoot } from "./planning-page-layout-root";
import { ProjectLayoutRoot } from "./project-layout-root";

vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));

type RouteProps = { params: Readonly<Record<string, string | undefined>> };
/** The app's route module at the route, by its params. */
function RouteOf({ Component }: { Component: unknown }) {
  const Of = Component as ComponentType<RouteProps>;
  return <Of params={useParams()} />;
}
function ProjectView() {
  const { workspaceSlug = "", projectId = "", viewId } = useParams();
  return (
    <ViewActionsHost key={viewId} workspaceSlug={workspaceSlug} container={{ kind: "project", projectId }}>
      <RouteOf Component={ProjectViewPage} />
    </ViewActionsHost>
  );
}
function WorkspaceView() {
  const { workspaceSlug = "", globalViewId } = useParams();
  return (
    <ViewActionsHost
      key={globalViewId}
      workspaceSlug={workspaceSlug}
      container={{ kind: "workspace", workspaceId: tab.workspace.id, workspaceSlug }}
    >
      <RouteOf Component={WorkspaceViewPage} />
    </ViewActionsHost>
  );
}
const Profile = () => <ProfileIssuesPage type={useParams().profileViewId as TProfileViews} />;

/** A page's address, and what of the query of its list is its own. */
type At = { path: string; list: string; query?: Record<string, string> };
/** Each kind of page: two of it, one after the other. */
const PAGES: Record<string, [At, At]> = {
  "a project's": [
    { path: "projects/A/issues", list: "projects/A" },
    { path: "projects/B/issues", list: "projects/B" },
  ],
  "a cycle's": [
    { path: "projects/A/cycles/c-1", list: "projects/A", query: { cycle_id: "c-1" } },
    { path: "projects/A/cycles/c-2", list: "projects/A", query: { cycle_id: "c-2" } },
  ],
  "a module's": [
    { path: "projects/A/modules/m-1", list: "projects/A", query: { module_id: "m-1" } },
    { path: "projects/A/modules/m-2", list: "projects/A", query: { module_id: "m-2" } },
  ],
  "a project's view's": [
    { path: "projects/A/views/v-urgent", list: "projects/A", query: { priority: "urgent" } },
    { path: "projects/A/views/v-low", list: "projects/A", query: { priority: "low" } },
  ],
  "a project's archive's": [
    { path: "projects/A/archives/issues", list: "projects/A", query: { archived: "true" } },
    { path: "projects/B/archives/issues", list: "projects/B", query: { archived: "true" } },
  ],
  "a workspace's view's": [
    { path: "workspace-views/w-urgent", list: "workspaces/ws", query: { priority: "urgent" } },
    { path: "workspace-views/w-low", list: "workspaces/ws", query: { priority: "low" } },
  ],
  "a workspace's default view's": [
    { path: "workspace-views/all-issues", list: "workspaces/ws" },
    { path: "workspace-views/created", list: "workspaces/ws", query: { created_by_id: "me" } },
  ],
  "a member's": [
    { path: "profile/u-me/assigned", list: "workspaces/ws/members/u-me", query: { relation: "assigned" } },
    { path: "profile/u-me/created", list: "workspaces/ws/members/u-me", query: { relation: "created" } },
  ],
  "another member's": [
    { path: "profile/u-me/assigned", list: "workspaces/ws/members/u-me", query: { relation: "assigned" } },
    { path: "profile/u-bob/assigned", list: "workspaces/ws/members/u-bob", query: { relation: "assigned" } },
  ],
};
const isOf = ({ list, query = {} }: At, call: Call) =>
  call.path === `/api/v0/${list}/issues` && Object.entries(query).every(([name, value]) => call.query[name] === value);

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let navigate: NavigateFunction;
/** The two pages of the test, and whether nerve refuses the list of the first. */
let pages: [At, At];
let refuses: boolean;
const readsOf = (at: At) => tab.nerve.calls.filter((call) => isOf(at, call)).length;
const rows = () => [
  ...new Set([...document.querySelectorAll<HTMLElement>("[data-issue-id]")].map((row) => row.dataset.issueId)),
];
const said = () => [...document.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent);

beforeEach(async () => {
  localStorage.clear();
  tab = await issueSelectionTab();
  const a = tab.project;
  const b = projectOf("B", tab.workspace.id, { id: "B" });
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [a, b]);
  await seedAccount(tab.nerve, tab.app.user, accountOf("me"));
  await loadCycle(tab.nerve, tab.app.planning.cycles, cycleOf(a, "One", { id: "c-1" }));
  await loadCycle(tab.nerve, tab.app.planning.cycles, cycleOf(a, "Two", { id: "c-2" }));
  await loadModule(tab.nerve, tab.app.planning.modules, moduleOf(a, "One", { id: "m-1" }));
  await loadModule(tab.nerve, tab.app.planning.modules, moduleOf(a, "Two", { id: "m-2" }));
  const views = (["urgent", "low"] as const).flatMap((priority) => [
    viewOf(a, priority, ME, { id: `v-${priority}`, filters: { priority: [priority] } }),
    workspaceViewOf(tab.workspace, priority, ME, { id: `w-${priority}`, filters: { priority: [priority] } }),
  ]);
  refuses = false;
  const states = tab.nerve.respond;
  tab.nerve.respond = (call) => {
    const view = views.find(({ id }) => call.path === `/api/v0/views/${id}`);
    if (call.path.endsWith("/issues")) {
      const at = pages.findLastIndex((page) => isOf(page, call));
      const project_id = pages[at]!.list === "projects/B" ? "B" : "A";
      const row = {
        ...issueOf(`row-${at}`),
        project_id,
        archived_at: call.query.archived ? "2026-10-30T00:00:00Z" : null,
      };
      call.answer(at === 0 && refuses ? problem(403, "forbidden") : json(200, issuePageOf([row])));
    } else if (call.path.endsWith("/preferences")) call.answer(json(200, preferencesOf()));
    else if (view) call.answer(json(200, view));
    else if (call.path.endsWith("/states")) states?.(call);
    else call.answer(json(200, { data: [] }));
  };
});
afterEach(async () => {
  await tab.close();
  localStorage.clear();
});

/** Tells the stores of the route once it is drawn, as the app does (store-wrapper.tsx). */
function Where() {
  navigate = useNavigate();
  const projectId = useMatch("/ws/projects/:projectId/*")?.params.projectId;
  useEffect(() => tab.app.router.setQuery({ workspaceSlug: "ws", projectId }), [projectId]);
  return null;
}
/** The first page, open, its list refused as SWR reads it again. */
async function refused(kind: string) {
  pages = PAGES[kind]!;
  const cache = new Map();
  await tab.render(
    <SWRConfig value={{ provider: () => cache }}>
      <MemoryRouter initialEntries={[`/ws/${pages[0].path}`]}>
        <Where />
        <Routes>
          <Route path=":workspaceSlug">
            <Route path="projects/:projectId/issues" element={<ProjectLayoutRoot />} />
            <Route
              path="projects/:projectId/cycles/:cycleId"
              element={<PlanningPageLayoutRoot storeType={EIssuesStoreType.CYCLE} />}
            />
            <Route
              path="projects/:projectId/modules/:moduleId"
              element={<PlanningPageLayoutRoot storeType={EIssuesStoreType.MODULE} />}
            />
            <Route path="projects/:projectId/views/:viewId" element={<ProjectView />} />
            <Route path="projects/:projectId/archives/issues" element={<ArchivedIssueLayoutRoot />} />
            <Route path="workspace-views/:globalViewId" element={<WorkspaceView />} />
            <Route path="profile/:userId/:profileViewId" element={<Profile />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SWRConfig>
  );
  await act(async () => until(() => rows().length > 0, "the first page's list"));
  expect(rows()).toEqual(["row-0"]);
  refuses = true;
  await backOnline();
  await settle();
  expect([rows(), said()], "once nerve refuses it").toEqual([[], ["errors.forbidden"]]);
}

describe.each(Object.keys(PAGES))("%s page, its list refused", (kind) => {
  it("asks for it still, and shows its rows once nerve gives them again", async () => {
    await refused(kind);
    const asked = readsOf(pages[0]);
    refuses = false;
    await backOnline();
    await settle();
    expect(readsOf(pages[0])).toBeGreaterThan(asked);
    expect([rows(), said()]).toEqual([["row-0"], []]);
  });

  it("is of that page alone: the next of its kind asks for its own, and shows it", async () => {
    await refused(kind);
    const asked = readsOf(pages[1]);
    await act(async () => void navigate(`/ws/${pages[1].path}`));
    await settle();
    expect(readsOf(pages[1])).toBeGreaterThan(asked);
    expect([rows(), said()]).toEqual([["row-1"], []]);
  });
});
