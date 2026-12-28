// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams, type RouteObject } from "react-router";
import type { RouteConfigEntry } from "@react-router/dev/routes";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import routes from "@/app/routes";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { issueDetailOf, issuePageOf, listIssue } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { rowOf } from "@/store/planning/fake-cycles";
import { moduleRowOf } from "@/store/planning/fake-modules";
import {
  cycleOf,
  labelOf,
  loadProjects,
  moduleOf,
  preferencesOf,
  projectMemberOf,
  projectOf,
  stateOf,
} from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";

// A project's archives, each at its address and under the layouts the app's route table gives it: its work items, one
// of them, its cycles and its modules. Opened by its address (a reload, a link from somebody else) an archive reads
// what the project's own pages read, its labels and its members with it; a project that is not found, that is not the
// caller's or that is archived shows why, and nothing of its archive is read; and a Back or a Forward to another
// project's archive leaves behind what the first had open, a dialog, or out, a restore. Real stores and pages; the page
// around them is not mounted (the sidebar, the workspace's wrapper).

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "archives" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "archives" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
// the switcher of projects in the pages' breadcrumbs is another page's
vi.mock("@/components/breadcrumbs/project", () => ({ ProjectBreadcrumb: () => null }));
// jsdom lays nothing out: the rows are drawn as in view, and a drag scrolls nothing.
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({
  autoScrollForElements: () => () => {},
}));
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));

const ARCHIVED_AT = "2026-10-20T09:00:00Z";
const ARCHIVES = "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/";
type RouteProps = { params: Readonly<Record<string, string | undefined>> };
const files = import.meta.glob<{ default: ComponentType<RouteProps> }>("./**/{layout,page}.tsx", { eager: true });
function Routed({ file }: { file: string }) {
  const Component = files[file.replace(ARCHIVES, "./")]!.default;
  return <Component params={useParams()} />;
}
/** The archives' part of the route table, as it nests them. */
const archives = (entries: RouteConfigEntry[] = []): RouteObject[] =>
  entries.flatMap((entry) =>
    entry.file.startsWith(ARCHIVES)
      ? [{ path: entry.path, element: <Routed file={entry.file} />, children: archives(entry.children) }]
      : archives(entry.children)
  );

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let router: ReturnType<typeof createMemoryRouter>;
/** What nerve gives of the projects: A, and B beside it. */
let projects: Record<string, Project>;
let bug: ReturnType<typeof labelOf>;

/** nerve's answer to a page's read: the project's own, its archives', and what an archived work item shows. */
function answerTo(call: Call): Response | undefined {
  if (call.method !== "GET") return undefined;
  const [, id = "", resource = ""] = /^\/api\/v0\/projects\/([^/]+)\/?(.*)$/.exec(call.path) ?? [];
  const project = projects[id];
  if (id && !project) return problem(404, "project.not_found");
  if (project) {
    const list: Record<string, unknown[]> = {
      labels: [bug],
      members: [projectMemberOf(project, "alice", 20)],
      states: [stateOf(project, "Done", "completed", 1, { id: "state" })],
      cycles: call.query.archived ? [rowOf(cycleOf(project, "Spring", { archived_at: ARCHIVED_AT }))] : [],
      modules: call.query.archived ? [moduleRowOf(moduleOf(project, "Docs", { archived_at: ARCHIVED_AT }))] : [],
    };
    if (resource === "") return json(200, project);
    if (resource === "issues") return json(200, call.query.group_by ? grouped() : issuePageOf([old(id)]));
    return json(200, { data: list[resource] });
  }
  if (call.path.startsWith("/api/v0/me/projects/")) return json(200, preferencesOf());
  if (/^\/api\/v0\/issues\/[^/]+$/.test(call.path))
    return json(200, { ...issueDetailOf("old"), label_ids: [bug.id], archived_at: ARCHIVED_AT });
  return json(200, { data: [], next_cursor: null });
}
const old = (projectId = "A") => ({
  ...listIssue(`old-${projectId}`, 1, { project_id: projectId, label_ids: [bug.id], created_by_id: "u-alice" }),
  archived_at: ARCHIVED_AT,
});
const grouped = () => ({
  total: 2,
  groups: [
    { key: bug.id, total: 1, data: [old()], next_cursor: null },
    {
      key: "none",
      total: 1,
      data: [{ ...listIssue("plain", 2), archived_at: ARCHIVED_AT }],
      next_cursor: null,
    },
  ],
});

beforeEach(async () => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  localStorage.clear();
  toasts.length = 0;
  tab = await issueSelectionTab();
  bound.app = tab.app;
  const { project, workspace } = tab;
  projects = {
    A: { ...project, member_role: 20 },
    B: projectOf("B", workspace.id, { id: "B", member_role: 20 }),
  };
  bug = labelOf(project, "Bug", 1);
  tab.nerve.respond = undefined;
  await seedAccount(tab.nerve, tab.app.user, accountOf("alice"));
});
afterEach(async () => {
  await tab.close();
  router.dispose();
  localStorage.clear();
});

/** The page at the last of the addresses, the others behind it in the browser's history; the caller an admin of A and B. */
async function open(...paths: string[]) {
  const { app, nerve, workspace } = tab;
  const listed = Object.values(projects).filter((project) => project.archived_at === null);
  await loadProjects(nerve, app.projectRoot.project, workspace, listed);
  nerve.calls.length = 0;
  nerve.respond = (call) => {
    const answer = answerTo(call);
    if (answer) call.answer(answer);
  };
  router = createMemoryRouter([...archives(routes), { path: "*", element: null }], {
    initialEntries: paths.map((path) => `/ws/projects/${path}`),
  });
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <RouterProvider router={router} />
    </SWRConfig>
  );
  await settle();
}
const settle = () => act(async () => vi.advanceTimersByTimeAsync(300));
const text = () => document.body.textContent ?? "";
const textsOf = (selector: string) => [...document.querySelectorAll(selector)].map((element) => element.textContent);
/** The page's requests of nerve, each as "<path>", with what narrows a list. */
const reads = () => tab.nerve.calls.map((call) => call.path + (call.query.archived ? "?archived" : ""));
const click = (element: HTMLElement | null | undefined) =>
  act(async () => {
    expect(element).toBeTruthy();
    element!.click();
    await vi.advanceTimersByTimeAsync(300);
  });

it.each([
  ["its work items", "A/archives/issues", "/api/v0/projects/A/issues?archived"],
  ["a work item", "A/archives/issues/old", "/api/v0/issues/old"],
  ["its cycles", "A/archives/cycles", "/api/v0/projects/A/cycles?archived"],
  ["its modules", "A/archives/modules", "/api/v0/projects/A/modules?archived"],
])("%s: reads what the project's own pages read, its labels and its members with it", async (_, path, archive) => {
  await open(path);
  expect(reads()).toEqual(
    expect.arrayContaining([
      "/api/v0/projects/A",
      "/api/v0/me/projects/A/preferences",
      "/api/v0/projects/A/labels",
      "/api/v0/projects/A/members",
      "/api/v0/projects/A/states",
      archive,
    ])
  );
});

it.each([
  { page: "issues", crumb: "work_items", title: "issue.archive.list" },
  { page: "cycles", crumb: "cycles", title: "project_cycles.archived_cycles" },
  { page: "modules", crumb: "modules", title: "project_module.archived_modules" },
])(
  "names the archive of its $page in the page's language: its crumbs, its tabs, the browser's title",
  async (archive) => {
    await open(`A/archives/${archive.page}`);
    // each crumb with its tooltip, before anything else of the page
    expect(textsOf("[aria-describedby]").slice(0, 2)).toEqual(["archives", archive.crumb]);
    expect(textsOf('a[href^="/ws/projects/A/archives/"] > span')).toEqual(["work_items", "cycles", "modules"]);
    expect(document.title).toBe(`${projects.A!.name} - ${archive.title}`);
  }
);

it("shows a work item's label in the list and on its own page", async () => {
  await open("A/archives/issues");
  expect(document.querySelector('[data-issue-id="old-A"]')?.textContent).toContain("Bug");
  await act(async () => router.navigate("/ws/projects/A/archives/issues/old"));
  await settle();
  expect(text()).toContain("issue.archive.banner_message");
  expect(text()).toContain("Bug");
});

it("grouped by labels, shows every row, each under its label", async () => {
  localStorage.setItem(
    "issue_local_filters",
    JSON.stringify([
      {
        key: "ARCHIVED",
        workspaceSlug: "ws",
        viewId: "A",
        userId: "u-alice",
        filters: { display_filters: { group_by: "labels" } },
      },
    ])
  );
  await open("A/archives/issues");
  const groups = [...document.querySelectorAll('[class~="group/list-header"]')].map((header) => ({
    name: header.querySelector("button[aria-expanded]")?.getAttribute("aria-label"),
    rows: [...(header.parentElement?.parentElement?.querySelectorAll('[id^="issue_"]') ?? [])].map(
      (row) => row.id.split("_")[1]
    ),
  }));
  expect(groups).toEqual([
    { name: "Bug", rows: ["old-A"] },
    { name: "common.none", rows: ["plain"] },
  ]);
});

const PAGES = ["archives/issues", "archives/issues/old", "archives/cycles", "archives/modules"];
it.each(
  PAGES.flatMap((page) => [
    { page, project: "not found", fields: undefined, says: "project_empty_state.invalid_project.title" },
    { page, project: "not joined", fields: { member_role: null }, says: "project_empty_state.no_access.cta_primary" },
    { page, project: "archived", fields: { archived_at: ARCHIVED_AT }, says: "project_empty_state.archived.title" },
  ])
)("$page of a project $project: says so, and reads nothing else of it", async ({ page, fields, says }) => {
  if (fields) projects.A = { ...projects.A!, ...fields };
  else delete projects.A;
  await open(`A/${page}`);
  expect(text()).toContain(says);
  expect(reads()).toEqual(["/api/v0/projects/A"]);
});

it("takes a work item's page away with its project, and reads it anew once the project is the caller's again", async () => {
  await open("A/archives/issues/old");
  const { app, nerve, workspace } = tab;
  const caller = (listed: Project[]) =>
    act(async () => loadProjects(nerve, app.projectRoot.project, workspace, listed));
  const shown = () => text().includes("A-1") || text().includes("issue.archive.banner_message");
  expect(shown()).toBe(true);
  nerve.respond = undefined;
  await caller([]);
  expect(shown()).toBe(false);
  expect(text()).toContain("project_empty_state.invalid_project.title");
  const before = nerve.to("/api/v0/issues/old").length;
  await caller([projects.A!]);
  await until(() => nerve.to("/api/v0/issues/old").length > before, "the work item's read");
  expect(shown()).toBe(false);
});

/** Goes to another entry of the browser's history: -1 as Back does, 1 as Forward does. */
const go = async (by: number) => {
  await act(async () => router.navigate(by));
  await settle();
  return router.state.location.pathname;
};
/**
 * The archives' pages of the two projects, B's behind A's in the browser's history, both read: the caller has been to
 * each, and is at A's. What is left behind from then on is left by the layout, not by a read of B that is out.
 */
async function openBoth(page: string) {
  await open(`B/archives/${page}`, `A/archives/${page}`);
  expect(await go(-1)).toBe(`/ws/projects/B/archives/${page}`);
  expect(await go(1)).toBe(`/ws/projects/A/archives/${page}`);
}
const dialog = () => document.querySelector('[role="dialog"]');
/** Chooses an item of the last row's menu. */
const choose = async (item: string) => {
  await click([...document.querySelectorAll<HTMLElement>('button[aria-haspopup="menu"]')].at(-1));
  await click([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((one) => one.textContent === item));
};

// The dialog is a row's and goes with its project's list, mounted afresh by the layout or not; that the layout mounts
// each project's pages afresh is what the restores after this show.
it("leaves the confirmation open on one project's archived work items behind, going to another's and coming back", async () => {
  await openBoth("issues");
  await choose("common.actions.delete");
  expect(dialog()).not.toBeNull();
  expect(await go(-1)).toBe("/ws/projects/B/archives/issues");
  expect(dialog()).toBeNull();
  expect(await go(1)).toBe("/ws/projects/A/archives/issues");
  expect(dialog()).toBeNull();
});

it.each([
  { kind: "cycles", path: "/api/v0/cycles/c-A-Spring/unarchive", restored: () => cycleOf(projects.A!, "Spring") },
  { kind: "modules", path: "/api/v0/modules/m-A-Docs/unarchive", restored: () => moduleOf(projects.A!, "Docs") },
])(
  "a restore of a project's archived $kind, answered once the caller has gone to another project's, says nothing and leaves him there",
  async ({ kind, path, restored }) => {
    await openBoth(kind);
    await choose("common.actions.restore");
    await until(() => tab.nerve.to(path).length === 1, "the restore");
    expect(await go(-1)).toBe(`/ws/projects/B/archives/${kind}`);
    await act(async () => tab.nerve.to(path)[0]!.answer(json(200, restored())));
    await settle();
    expect(toasts).toEqual([]);
    expect(router.state.location.pathname).toBe(`/ws/projects/B/archives/${kind}`);
  }
);
