/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, type Locator, type Page } from "@playwright/test";

import { requestsElsewhere, type PageWatch } from "./browser";

// The whole app's tour (M8 P7c spec §2.10, R8; M4-06*): every page of the build, visited, sends nothing to another
// origin and meets no Content-Security-Policy violation. "Every page" is the build's: the tour's table names each route
// of the route manifest that has a path or is an index (manifestRoutes, route-modules.ts), "*" among them (an address
// of no page, the 404 page), and whole-app-requests.spec.ts checks that the table and the manifest name the same routes.
// A route may have several stops (the profile settings' tabs; a list in two layouts); a stop that redirects says where.

/** What the world of the tour's page tests is called: whole-app-requests.spec.ts makes it through the API. */
export const NAMES = {
  project: "Web",
  archivedProject: "Old",
  issue: "Fix the login",
  callout: "Check the session first.",
  archivedIssue: "Old note",
  assigned: "Review the login",
  cycle: "Sprint 1",
  module: "Release 1",
  view: "Urgent",
  workspaceView: "Urgent everywhere",
  intake: "Support the login",
  draft: "Unfinished",
  label: "Bug",
  token: "deploy",
} as const;

/**
 * The values of the routes' parameters in the world a page test made (workspaceSlug, projectId, workItem…): a stop's
 * address is its route's path, or its own address, with each :name replaced by its value.
 */
export type TourWorld = Readonly<Record<string, string>>;

/** Which page test visits a stop: ① signed out, ② signed in to the workspace, ③ its settings and the account's. */
export type Tour = "signed out" | "workspace" | "settings";

/** A stop of the tour. */
export interface TourStop {
  /** The route of the build's manifest it visits: its whole path, "/" for the index. */
  readonly route: string;
  readonly tour: Tour;
  /** The page, as the step and a failure name it. */
  readonly page: string;
  /** The address it loads, where it is not the route's path; :name as in the route. */
  readonly address?: string;
  /** Where the route sends the visitor (the 404 page, or a page of another route): its address, as address. */
  readonly redirectsTo?: string;
  /** The page's main area, a heading, a button or a link: drawn, the page has loaded what it shows. */
  readonly shown: (page: Page) => Locator;
  /** What the stop does on the page once it is shown, before the page is judged. */
  readonly act?: (page: Page, watch: PageWatch) => Promise<void>;
}

/** The address of template in the world w: each :name its value (none missing). */
export function addressIn(template: string, w: TourWorld): string {
  return template.replace(/:(\w+)/g, (_, name: string) => {
    const value = w[name];
    if (value === undefined) throw new Error(`the tour's world has no ${name} for ${template}`);
    return value;
  });
}

/**
 * Checks that page, since watch began, met no Content-Security-Policy violation and sent nothing to another origin
 * (M8 P7c spec §2.10): where names the page in the failure. The CSP first: a request the CSP blocks is a violation in
 * every engine, and Chromium may report it as a request too.
 */
export function expectNothingElsewhere(page: Page, watch: PageWatch, where: string): void {
  expect(watch.cspViolations, `the CSP violations on ${where}`).toEqual([]);
  expect(requestsElsewhere(page, watch), `the requests to another origin from ${where}`).toEqual([]);
}

/** The page's own region: its header with its crumbs and its content, not the app's sidebar. */
const main = (page: Page) => page.locator("main");
/** A text of the page's own region, exactly. */
const text = (said: string) => (page: Page) => main(page).getByText(said, { exact: true }).first();
/** A button, by its name, exactly. */
const button = (name: string) => (page: Page) => page.getByRole("button", { name, exact: true });
/** A text box, by its name, exactly. */
const textbox = (name: string) => (page: Page) => page.getByRole("textbox", { name, exact: true });
/** A heading, by its name, exactly. */
const heading = (name: string) => (page: Page) => page.getByRole("heading", { name, exact: true }).first();

/**
 * Opens the emoji picker of the callout of the work item's description (its icon's button) and waits until it has
 * drawn the emoji nerve serves, or something was blocked or sent elsewhere: frimousse's default is a CDN (M3 design
 * 7.7), which the page's CSP blocks (M8 P7c spec §2.10, t10-mut-emoji).
 */
async function openCalloutPicker(page: Page, watch: PageWatch): Promise<void> {
  await button("Callout icon")(page).click();
  const emoji = page.getByRole("gridcell").first();
  const settled = async () =>
    (await emoji.isVisible()) || watch.cspViolations.length + requestsElsewhere(page, watch).length > 0;
  await expect
    .poll(settled, { message: "the picker's emoji drawn, or something blocked or sent elsewhere" })
    .toBe(true);
}

/** Switches the work items' list to the board, as its header's button does. */
async function asBoard(page: Page): Promise<void> {
  const board = button("Board Layout")(page);
  await board.click();
  await expect(board).toHaveAttribute("aria-pressed", "true");
  await expect(text(NAMES.issue)(page)).toBeVisible();
}

// This ordinary tour visits only the empty list and a page without a pending
// request. Decisions and details belong to the isolated connection stories.
async function noDecision(page: Page, watch: PageWatch) {
  const privateRequests = watch.requestUrls.filter((url) =>
    /^\/api\/v0\/me\/(?:consents(?:\/|$)|connections\/)/.test(new URL(url).pathname)
  );
  expect(privateRequests.length).toBe(0);
  await expect(main(page).locator('button[value="allow"], button[value="disconnect"]')).toHaveCount(0);
}

type More = Partial<Pick<TourStop, "address" | "redirectsTo" | "act">>;
/** A stop of ①, ② or ③: its route, its page, its main area and what more it has. */
const stopOf =
  (tour: Tour) =>
  (route: string, page: string, shown: TourStop["shown"], more: More = {}): TourStop => ({
    route,
    tour,
    page,
    shown,
    ...more,
  });
const out = stopOf("signed out");
const ws = stopOf("workspace");
const set = stopOf("settings");
/** A project's page, by its path under the project's address. */
const project = "/:workspaceSlug/projects/:projectId";
/** The project's settings. */
const projectSettings = "/:workspaceSlug/settings/projects/:projectId";

/** The tour's table: each stop, in the order its page test visits them. */
export const TOUR: readonly TourStop[] = [
  // ① Signed out.
  out("/", "the sign-in page", (page) => page.getByLabel("Email", { exact: true })),
  out("/sign-up", "the sign-up page", button("Create account")),
  out("/api-docs", "the API docs", heading("Describe this instance")),
  out(
    "/workspace-invitations",
    "a stale invitation's link",
    (page) => page.getByText("This invitation link is not valid."),
    {
      address: "/workspace-invitations?invitation_id=00000000-0000-4000-8000-000000000000&token=stale",
    }
  ),
  out(
    "/*",
    "an address of no page, the 404 page",
    (page) => page.getByRole("link", { name: "Go to Home", exact: true }),
    { address: "/no-such-page/here" }
  ),
  // ② Signed in, the workspace's admin: first her onboarding (the account not onboarded yet), then her workspace.
  ws("/onboarding", "the onboarding", (page) => page.getByText("Create your profile.", { exact: true })),
  ws("/create-workspace", "a new workspace", (page) => page.locator("#workspaceName")),
  ws("/:workspaceSlug", "the workspace's home", (page) => page.getByRole("region", { name: "Recents", exact: true })),
  ws("/:workspaceSlug/projects", "the projects", text(NAMES.project)),
  ws(`${project}/issues`, "the work items, as a list", text(NAMES.issue)),
  ws(`${project}/issues`, "the work items, as a board", text(NAMES.issue), { act: asBoard }),
  ws(`${project}/issues/:issueId`, "a work item, by its project's address", text(NAMES.callout), {
    redirectsTo: "/:workspaceSlug/browse/:workItem",
  }),
  ws("/:workspaceSlug/browse/:workItem", "a work item, its callout's emoji picker open", text(NAMES.callout), {
    act: openCalloutPicker,
  }),
  ws(`${project}/cycles`, "the cycles", text(NAMES.cycle)),
  ws(`${project}/cycles/:cycleId`, "a cycle", text(NAMES.issue)),
  ws(`${project}/modules`, "the modules", text(NAMES.module)),
  ws(`${project}/modules/:moduleId`, "a module", text(NAMES.issue)),
  ws(`${project}/views`, "the views", text(NAMES.view)),
  ws(`${project}/views/:viewId`, "a view", text(NAMES.view)),
  ws("/:workspaceSlug/workspace-views", "the workspace's views", text(NAMES.workspaceView)),
  ws("/:workspaceSlug/workspace-views/:globalViewId", "a view of the workspace", text(NAMES.workspaceView)),
  ws(`${project}/intake`, "the intake", text(NAMES.intake)),
  ws("/:workspaceSlug/drafts", "the drafts", text(NAMES.draft)),
  ws("/:workspaceSlug/notifications", "the notifications", (page) =>
    main(page).getByRole("listitem").filter({ hasText: NAMES.assigned }).first()
  ),
  ws("/:workspaceSlug/projects/archives", "the archived projects", (page) =>
    page.getByRole("article", { name: NAMES.archivedProject, exact: true })
  ),
  ws(`${project}/archives/issues`, "the archived work items", text(NAMES.archivedIssue)),
  ws(`${project}/archives/issues/:archivedIssueId`, "an archived work item", text(NAMES.archivedIssue)),
  ws(`${project}/archives/cycles`, "the archived cycles", heading("No archived cycles yet")),
  ws(`${project}/archives/modules`, "the archived modules", heading("No archived Modules yet")),
  ws("/:workspaceSlug/profile/:userId", "her profile, assigned to her", text(NAMES.assigned), {
    redirectsTo: "/:workspaceSlug/profile/:userId/assigned",
  }),
  ws("/:workspaceSlug/profile/:userId/:profileViewId", "her profile, created by her", text(NAMES.issue), {
    address: "/:workspaceSlug/profile/:userId/created",
  }),
  // ③ The workspace's settings, its project's and the account's.
  set("/:workspaceSlug/settings", "the workspace's settings", textbox("Workspace name")),
  set("/:workspaceSlug/settings/members", "its members", button("Add member")),
  set("/:workspaceSlug/settings/webhooks", "its webhooks", heading("Webhooks")),
  set("/:workspaceSlug/settings/webhooks/:webhookId", "a webhook", heading("Webhook")),
  set("/:workspaceSlug/settings/webhooks/:webhookId/deliveries", "a webhook's deliveries", heading("Deliveries")),
  set("/:workspaceSlug/settings/projects", "the projects' settings", textbox("Project name"), {
    redirectsTo: projectSettings,
  }),
  set(projectSettings, "the project's settings", textbox("Project name")),
  set(`${projectSettings}/members`, "the project's members", heading("Members")),
  set(`${projectSettings}/features/cycles`, "the project's cycles", heading("Cycles")),
  set(`${projectSettings}/features/modules`, "the project's modules", heading("Modules")),
  set(`${projectSettings}/features/views`, "the project's views", heading("Views")),
  set(`${projectSettings}/features/intake`, "the project's intake", heading("Intake")),
  set(`${projectSettings}/states`, "the project's states", heading("States")),
  set(`${projectSettings}/labels`, "the project's labels", text(NAMES.label)),
  set(`${projectSettings}/automations`, "the project's automations", heading("Automations")),
  ...(
    [
      ["general", button("Change avatar")],
      ["security", heading("Change password")],
      ["preferences", heading("Preferences")],
      ["api-tokens", text(NAMES.token)],
      ["api-calls", heading("API Call Log")],
    ] as const
  ).map(([tab, shown]) =>
    set("/settings/profile/:profileTabId", `the account's settings, ${tab}`, shown, {
      address: `/settings/profile/${tab}`,
    })
  ),
  set("/settings/connections", "the account's empty connected apps", text("No apps are connected to this account."), {
    act: async (page, watch) => {
      await expect(heading("Connected apps")(page)).toBeVisible();
      await noDecision(page, watch);
    },
  }),
  set(
    "/settings/connections/authorize",
    "a connection review with no request",
    text("This request is unavailable or expired. Try again or start a new request from the app."),
    {
      act: async (page, watch) => {
        await expect(button("Try again")(page)).toBeVisible();
        await noDecision(page, watch);
      },
    }
  ),
];

/** The stops of the page test of tour, in order. */
export function stopsOf(tour: Tour): readonly TourStop[] {
  return TOUR.filter((stop) => stop.tour === tour);
}
