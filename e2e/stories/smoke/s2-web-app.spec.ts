import { expectArrival } from "../../fixtures/addresses";
import { c12Evidence } from "../../fixtures/c12-evidence";
import type { Page, Request, Response, TestInfo } from "@playwright/test";

import {
  addProjectMembers,
  archiveProject,
  changeProject,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
  type Project,
} from "../../fixtures/api";
import { accountId, emailFor, register, type AuthTokens } from "../../fixtures/auth";
import { signInPath } from "../../fixtures/auth-pages";
import { expectQuietConsole, requestsElsewhere, watchPage, type PageWatch } from "../../fixtures/browser";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { addFilterButton, displayButton } from "../../fixtures/locators/list-controls";
import { workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import {
  APP,
  ARCHIVED,
  FAVORITES,
  GENERAL,
  INVITATIONS,
  PROJECT,
  PROJECT_MEMBER,
  RECENT_VISITS,
  VISIT,
  WORKSPACE,
  WORKSPACE_LABELS,
  WORKSPACE_MENU,
  valued,
} from "../../fixtures/mounts";
import { createIssue } from "../../fixtures/issues";
import { expectListPageQuiet } from "../../fixtures/issue-list-page";
import { registerOnboarded } from "../../fixtures/people";
import { answerTo } from "../../fixtures/requests";
import { watchStaticResources } from "../../fixtures/static-resources";
import { expect, test } from "../../fixtures/test";

/** A page of the frontend's router, not a file: nerve answers it with index.html. */
const deepLink = "/acme/projects/0199f1c2-7a1b-7c3d-8e4f-5a6b7c8d9e0f/issues";

interface Visit {
  document: Response;
  watch: PageWatch;
  /** Static resources that loaded, as "<status> <url>". */
  loaded: string[];
  /** Static resources that failed: an HTTP error, or refused or aborted by the browser. */
  failed: () => Promise<string[]>;
  /** Requests to any origin other than nerve's; the frontend is served same-origin. */
  elsewhere: string[];
}

/**
 * Opens path, signed out, and waits until the app has started: nerve has answered the one request the app
 * makes as it starts, for the instance's settings, and the sign-in page shows. Not networkidle: a request
 * whose answer the page never reads keeps the network busy, and the wait would last until the test's
 * timeout instead of failing on what the page sent.
 */
async function open(page: Page, path: string): Promise<Visit> {
  const watch = await watchPage(page);
  const resources = watchStaticResources(page);
  const [document] = await Promise.all([
    page.goto(path),
    page.waitForResponse((res) => new URL(res.url()).pathname === "/api/v0/instance", { timeout: 10_000 }),
  ]);
  if (!document) {
    throw new Error(`no document response for ${path}`);
  }
  await expect(page.getByRole("button", { name: "Go to workspace" })).toBeVisible();
  // Both theme variants must really load, including the one hidden by CSS.
  await expect
    .poll(() =>
      page
        .locator('img[alt="Nerve"]')
        .evaluateAll(
          (images: HTMLImageElement[]) =>
            images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)
        )
    )
    .toBe(true);
  return {
    document,
    watch,
    loaded: resources.loaded,
    failed: resources.failures,
    elsewhere: requestsElsewhere(page, watch),
  };
}

/**
 * Signed out, the app asks nerve for the instance's settings only: without a refresh token it neither
 * refreshes nor asks for /me (M2 design 7.1), so no API call fails; the page's Content-Security-Policy
 * blocks nothing of it (8.3); and its console has no error or warning.
 */
async function expectQuietSignedOut(page: Page, watch: PageWatch): Promise<void> {
  expect(watch.apiRequests).toEqual(["GET /api/v0/instance"]);
  expect(watch.apiFailures).toEqual([]);
  expect(watch.cspViolations).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  await expectQuietConsole(page, watch);
}

test("S2: a user opens the home page in a browser", async ({ page }) => {
  const { document, watch, loaded, failed, elsewhere } = await open(page, "/");

  expect(document.status()).toBe(200);
  expect(document.headers()["content-type"]).toBe("text/html; charset=utf-8");
  expect(document.headers()["content-security-policy"]).toMatch(/^default-src 'self'; script-src 'self' 'sha256-/);
  expect(loaded).toContainEqual(expect.stringMatching(/^200 .*\/assets\/[^/]+\.js$/));
  expect(await failed()).toEqual([]);
  expect(elsewhere).toEqual([]);
  await expectQuietSignedOut(page, watch);
});

test("S2: a user opens a deep link directly", async ({ page, request }) => {
  const { document, watch, failed, elsewhere } = await open(page, deepLink);

  expect(document.status()).toBe(200);
  expect(document.headers()["content-type"]).toBe("text/html; charset=utf-8");
  expect(await document.body()).toEqual(await (await request.get("/")).body());
  // Signed out, the page behind the sign-in goes to the sign-in page, which comes back to it.
  await expectArrival(page, signInPath(deepLink));
  expect(await failed()).toEqual([]);
  expect(elsewhere).toEqual([]);
  await expectQuietSignedOut(page, watch);
});

/** The accounts of the workspace S2 signs in to: its admin; a member and a guest of it in its project too; a member of it who is not. */
const ACCOUNTS = ["admin", "member", "guest", "project non-member"] as const;
type Account = (typeof ACCOUNTS)[number];

/** These local profile filters add one native relation read and the label catalog, with no preference fetch. */
const profileVisits = (member: "admin" | "member"): [path: string, requests: string[]][] =>
  ["assigned", "created", "subscribed"].map((relation) => [
    `/{slug}/profile/{${member}}/${relation}`,
    [...APP, ...WORKSPACE, ...FAVORITES, ...WORKSPACE_LABELS].concat(
      `GET /api/v0/workspaces/{slug}/members/{${member}}/issues?relation=${relation}&order_by=sort_order&sub_issue=false&limit=100`
    ),
  ]);

const archivedIssuesVisit: [path: string, requests: string[]] = [
  "/{slug}/projects/{project}/archives/issues",
  [
    ...APP,
    ...WORKSPACE,
    ...FAVORITES,
    ...PROJECT,
    ...PROJECT_MEMBER,
    // Its display filters are the browser's, not the project's preferences; an archive records no visit.
    "GET /api/v0/projects/{project}/issues?order_by=sort_order&sub_issue=true&limit=100&archived=true",
  ],
];
const draftsVisit: [path: string, requests: string[]] = [
  "/{slug}/drafts",
  [...APP, ...WORKSPACE, ...FAVORITES, ...WORKSPACE_LABELS, "GET /api/v0/workspaces/{slug}/drafts"],
];
/** The project's work items to a member of it: what they load, and extra (his sidebar's reads, his entry's record). */
const projectIssuesVisit = (...extra: string[]): [path: string, requests: string[]] => [
  "/{slug}/projects/{project}/issues",
  [
    ...APP,
    ...WORKSPACE,
    ...extra,
    ...PROJECT,
    ...PROJECT_MEMBER,
    "GET /api/v0/me/projects/{project}/preferences",
    "GET /api/v0/projects/{project}/issues?order_by=-created_at&sub_issue=true&limit=100",
  ],
];

/**
 * The pages each account opens, in order, each as its path ({slug}, {project}, {admin} and {guest} for their values:
 * the workspace's, the project's, the ids of its admin and its guest) and the requests it makes as it loads: "/", which
 * lands on the workspace's home; the workspace's projects page, whose call of its own fetch no other check holds; the
 * workspace's general settings and its members; the guest the admin's profile and his own, the card, from the members
 * the workspace's wrapper lists, and no work item (M3 design decision point 3, A; a member's profile lists his work
 * items, which are M4's); then the project's issues, settings, states and labels. The navigation and issue filters each read preferences.
 */
const REQUESTS: Record<Account, [path: string, requests: string[]][]> = {
  admin: [
    ["/", [...APP, ...WORKSPACE, ...FAVORITES, ...RECENT_VISITS]],
    ["/{slug}/projects", [...APP, ...WORKSPACE, ...FAVORITES, ...ARCHIVED]],
    ["/{slug}/settings", [...APP, ...WORKSPACE, ...GENERAL]],
    ["/{slug}/settings/members", [...APP, ...WORKSPACE, ...INVITATIONS]],
    archivedIssuesVisit,
    ...profileVisits("admin"),
    draftsVisit,
    projectIssuesVisit(...FAVORITES, ...VISIT),
    ["/{slug}/settings/projects/{project}", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER, ...GENERAL]],
    ["/{slug}/settings/projects/{project}/states", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER]],
    ["/{slug}/settings/projects/{project}/labels", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER]],
  ],
  member: [
    ["/", [...APP, ...WORKSPACE, ...FAVORITES, ...RECENT_VISITS]],
    ["/{slug}/projects", [...APP, ...WORKSPACE, ...FAVORITES, ...ARCHIVED]],
    ["/{slug}/settings", [...APP, ...WORKSPACE, ...GENERAL]],
    ["/{slug}/settings/members", [...APP, ...WORKSPACE]],
    archivedIssuesVisit,
    ...profileVisits("member"),
    draftsVisit,
    projectIssuesVisit(...FAVORITES, ...VISIT),
    ["/{slug}/settings/projects/{project}", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER, ...GENERAL]],
    ["/{slug}/settings/projects/{project}/states", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER]],
    ["/{slug}/settings/projects/{project}/labels", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER]],
  ],
  guest: [
    ["/", [...APP, ...WORKSPACE, ...RECENT_VISITS]],
    ["/{slug}/projects", [...APP, ...WORKSPACE, ...ARCHIVED]],
    ["/{slug}/settings", [...APP, ...WORKSPACE]],
    ["/{slug}/settings/members", [...APP, ...WORKSPACE]],
    ["/{slug}/profile/{admin}", [...APP, ...WORKSPACE]],
    ["/{slug}/profile/{guest}", [...APP, ...WORKSPACE]],
    ["/{slug}/profile/{admin}/assigned", [...APP, ...WORKSPACE]],
    ["/{slug}/profile/{admin}/created", [...APP, ...WORKSPACE]],
    ["/{slug}/profile/{admin}/subscribed", [...APP, ...WORKSPACE]],
    ["/{slug}/profile/{guest}/assigned", [...APP, ...WORKSPACE]],
    ["/{slug}/drafts", [...APP, ...WORKSPACE]],
    projectIssuesVisit(...VISIT),
    ["/{slug}/settings/projects/{project}", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER, ...GENERAL]],
    ["/{slug}/settings/projects/{project}/states", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER]],
    ["/{slug}/settings/projects/{project}/labels", [...APP, ...WORKSPACE, ...PROJECT, ...PROJECT_MEMBER]],
  ],
  "project non-member": [
    ["/", [...APP, ...WORKSPACE, ...FAVORITES, ...RECENT_VISITS]],
    ["/{slug}/projects", [...APP, ...WORKSPACE, ...FAVORITES, ...ARCHIVED]],
    ["/{slug}/settings", [...APP, ...WORKSPACE, ...GENERAL]],
    ["/{slug}/settings/members", [...APP, ...WORKSPACE]],
    ["/{slug}/projects/{project}/issues", [...APP, ...WORKSPACE, ...FAVORITES, ...PROJECT]],
    ["/{slug}/settings/projects/{project}", [...APP, ...WORKSPACE, ...PROJECT]],
    ["/{slug}/settings/projects/{project}/states", [...APP, ...WORKSPACE, ...PROJECT]],
    ["/{slug}/settings/projects/{project}/labels", [...APP, ...WORKSPACE, ...PROJECT]],
  ],
};

/**
 * Makes S2's workspace through the API: its admin creates it and a public project; a member and a guest of the
 * workspace join the project with the same roles; another member of the workspace does not. Returns the tokens of
 * each account, which have not been used in a browser yet, and the ids of its admin and its guest.
 */
async function acme(
  api: Api,
  testInfo: TestInfo
): Promise<{
  slug: string;
  project: Project;
  tokens: Record<Account, AuthTokens>;
  ids: { admin: string; member: string; guest: string };
}> {
  const signUp = async (label: string) => {
    const email = emailFor(testInfo, label);
    return { email, tokens: await registerOnboarded(api, email) };
  };
  const admin = await signUp("admin");
  const member = await signUp("member");
  const guest = await signUp("guest");
  const outsider = await signUp("outsider");
  const token = admin.tokens.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const project = await createProject(api, token, slug, { name: "Web", identifier: "WEB", network: 2 });
  const join = (who: { email: string; tokens: AuthTokens }, role: 5 | 15) =>
    inviteAndAccept(api, token, slug, { email: who.email, token: who.tokens.access_token }, role);
  await join(member, 15);
  await join(guest, 5);
  await join(outsider, 15);
  const ids = {
    admin: await accountId(api, token),
    member: await accountId(api, member.tokens.access_token),
    guest: await accountId(api, guest.tokens.access_token),
  };
  await addProjectMembers(api, token, project.id, [
    { member_id: ids.member, role: 15 },
    { member_id: ids.guest, role: 5 },
  ]);
  const tokens = {
    admin: admin.tokens,
    member: member.tokens,
    guest: guest.tokens,
    "project non-member": outsider.tokens,
  };
  return { slug, project, tokens, ids };
}

/** An API request's path and query, or undefined for a request of anything else. */
function apiPath(request: Request): string | undefined {
  const { pathname, search } = new URL(request.url());
  return pathname.startsWith("/api/") ? `${pathname}${search}` : undefined;
}

/**
 * Follows the API requests of page from now on, each as "<method> <path>" (with its query) with the names of names in
 * place of their values. between(from, to) gives the requests from the index from to the index to (the end when it is
 * left out), sorted, and how many of all the requests so far have not ended (answered or failed): a test polls for
 * none pending and its list, so that a wait that times out prints the difference; next() is the index of the next
 * request.
 */
function followRequests(page: Page, names: Record<string, string>) {
  const requests: string[] = [];
  let ended = 0;
  page.on("request", (request) => {
    const path = apiPath(request);
    if (path !== undefined) {
      const named = Object.entries(names).reduce((shown, [value, name]) => shown.replaceAll(value, name), path);
      requests.push(`${request.method()} ${named}`);
    }
  });
  const end = (request: Request) => {
    if (apiPath(request) !== undefined) {
      ended += 1;
    }
  };
  page.on("requestfinished", end);
  page.on("requestfailed", end);
  return {
    next: () => requests.length,
    between: (from: number, to?: number) => ({
      pending: requests.length - ended,
      requests: requests.slice(from, to).toSorted(),
    }),
  };
}

/**
 * The end of a story that loads one page: waits until the requests followed are exactly expected, none pending; then
 * no API request failed or went to an old address, the Content-Security-Policy blocked nothing and the page threw
 * nothing; its console is quiet; and, read once more after all that, nothing came after the list was
 * whole.
 */
async function expectExactly(
  page: Page,
  watch: PageWatch,
  requests: ReturnType<typeof followRequests>,
  expected: string[]
): Promise<void> {
  const whole = { pending: 0, requests: expected.toSorted() };
  await expect.poll(() => requests.between(0)).toEqual(whole);
  expect([watch.apiFailures, watch.oldApiRequests, watch.cspViolations, watch.pageErrors]).toEqual([[], [], [], []]);
  await expectQuietConsole(page, watch);
  expect(requests.between(0)).toEqual(whole);
}

for (const account of ACCOUNTS) {
  const visits = REQUESTS[account];
  test(`S2: the workspace's ${account} signs in and opens ${visits.map(([path]) => path).join(", then ")}, then the workspace menu`, async ({
    api,
    signedInPage,
  }, testInfo) => {
    const { slug, project, tokens, ids } = await acme(api, testInfo);
    const page = await signedInPage(tokens[account]);
    const watch = await watchPage(page);
    const names = {
      [slug]: "{slug}",
      [project.id]: "{project}",
      [ids.admin]: "{admin}",
      [ids.member]: "{member}",
      [ids.guest]: "{guest}",
    };
    const requests = followRequests(page, names);

    /** Opens path and waits until its requests are requested, none pending: gives the index of its first and its list. */
    const visit = async (path: string, requested: string[]) => {
      const load = { from: requests.next(), expected: requested.toSorted() };
      await page.goto(valued(path, names));
      if (path === "/{slug}/projects/{project}/issues") {
        const join = page.getByRole("button", { name: "Join project" });
        if (account === "project non-member") await expect(join).toBeVisible();
        else await expect(join).toHaveCount(0);
      }
      if (path === "/") await expectArrival(page, `/${slug}`);
      if (path.includes("/profile/")) {
        if (account === "guest") {
          await expect(
            page.getByText("You do not have the permission to access this page.", { exact: true })
          ).toBeVisible();
          await expect(displayButton(page)).toHaveCount(0);
          await expect(addFilterButton(page)).toHaveCount(0);
          await expect(page.getByRole("button", { name: /^(List|Board) Layout$/ })).toHaveCount(0);
          await expect(page.getByRole("link", { name: /^(Assigned|Created|Subscribed)$/ })).toHaveCount(0);
        } else await expect(page.getByRole("button", { name: "List Layout", exact: true })).toBeVisible();
      }
      if (path === "/{slug}/drafts") {
        const create = page.getByRole("button", { name: "Draft a work item", exact: true });
        if (account === "guest") {
          await expect(create).toBeDisabled();
          await expect(
            page.getByText("You do not have the permission to access this page.", { exact: true })
          ).toBeVisible();
        } else await expect(create).toBeEnabled();
      }
      if (path === archivedIssuesVisit[0]) await expect(displayButton(page)).toBeVisible();
      await expect.poll(() => requests.between(load.from)).toEqual({ pending: 0, requests: load.expected });
      if (path === "/{slug}/projects/{project}/issues" && account !== "project non-member") {
        const range = await page.evaluate(() => {
          const today = new Date();
          const first = new Date(today.getFullYear(), today.getMonth(), 1);
          const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
          first.setDate(first.getDate() - first.getDay());
          last.setDate(last.getDate() + 6 - last.getDay());
          return [first, last]
            .map(
              (day) =>
                `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`
            )
            .join("..");
        });
        const layouts = [
          ["Board Layout", "order_by=-created_at&sub_issue=true&group_by=state_id&limit=30"],
          ["Table Layout", "order_by=-created_at&sub_issue=true&limit=100"],
          ["Calendar Layout", `order_by=-created_at&sub_issue=true&group_by=target_date&limit=4&target_date=${range}`],
          ["List Layout", "order_by=-created_at&sub_issue=true&group_by=state_id&limit=50"],
        ];
        await layouts.reduce(async (prior, [button, query]) => {
          await prior;
          const from = requests.next();
          await page.getByRole("button", { name: button, exact: true }).click();
          const expected = [
            "PATCH /api/v0/me/projects/{project}/preferences",
            `GET /api/v0/projects/{project}/issues?${query}`,
          ].toSorted();
          await expect.poll(() => requests.between(from)).toEqual({ pending: 0, requests: expected });
          load.expected.push(...expected);
        }, Promise.resolve());
        load.expected.sort();
      }
      // API completion precedes font layout. Finish this page's fonts before the next hard navigation,
      // otherwise Firefox can report an aborted font from the page the test just replaced.
      expect(
        await page.evaluate(async () => {
          await document.fonts.ready;
          const failed: string[] = [];
          document.fonts.forEach((font) => {
            if (font.status === "error") failed.push(font.family);
          });
          return failed;
        })
      ).toEqual([]);
      return load;
    };
    // the pages load one after another
    const loads = await visits.reduce<Promise<{ from: number; expected: string[] }[]>>(
      (before, [path, requested]) => before.then(async (loaded) => [...loaded, await visit(path, requested)]),
      Promise.resolve([])
    );
    // What the wrapper of the project's settings, the last page, shows once nerve's read has answered: the join
    // screen to one who is no member of the project, the project's own pages to its members (M3 design 3.19, 7.6).
    const join = page.getByRole("button", { name: "Join project" });
    if (account === "project non-member") await expect(join).toBeVisible();
    else await expect(join).toHaveCount(0);
    // The workspace menu, opened on that page with its leaving, asks for what WORKSPACE_MENU lists (nothing).
    const menu = { from: requests.next(), expected: WORKSPACE_MENU.toSorted() };
    await workspaceMenuButton(page).click();
    await expect(page.getByRole("menuitem", { name: "Leave workspace" })).toBeVisible();
    await c12Evidence(page, "B21", `workspace-menu-${account}`);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: "Leave workspace" })).toHaveCount(0);

    expect(watch.apiFailures).toEqual([]);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.cspViolations).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    await expectQuietConsole(page, watch);
    // Nothing came after any list was whole, the menu's last.
    const lists = [...loads, menu];
    for (const [index, { from, expected }] of lists.entries()) {
      expect(requests.between(from, lists[index + 1]?.from)).toEqual({ pending: 0, requests: expected });
    }
  });
}

test("S2: the admin of two workspaces opens a project of one at the other's address: not found, the read alone", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { slug, tokens } = await acme(api, testInfo);
  const beta = `${slug}-beta`;
  await createWorkspace(api, tokens.admin.access_token, { name: "Beta", slug: beta });
  const lab = await createProject(api, tokens.admin.access_token, beta, { name: "Lab", identifier: "LAB", network: 2 });
  const page = await signedInPage(tokens.admin);
  const watch = await watchPage(page);
  const requests = followRequests(page, { [beta]: "{beta}", [slug]: "{slug}", [lab.id]: "{project}" });

  // a project counts in the address's workspace alone (M3 design 3.19): its own resources are not fetched here
  await page.goto(`/${slug}/settings/projects/${lab.id}`);
  await expect(page.getByText("Project not found")).toBeVisible();
  await expectExactly(page, watch, requests, [...APP, ...WORKSPACE, ...PROJECT]);
});

test("S2: the admin of a project opens it archived: the archived screen, and the project's read alone, not what its members read", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { slug, project, tokens } = await acme(api, testInfo);
  await archiveProject(api, tokens.admin.access_token, project.id);
  const page = await signedInPage(tokens.admin);
  const watch = await watchPage(page);
  const requests = followRequests(page, { [slug]: "{slug}", [project.id]: "{project}" });
  await page.goto(`/${slug}/projects/${project.id}/issues`);
  await expect(page.getByText("This project is archived")).toBeVisible();
  await expectExactly(page, watch, requests, [...APP, ...WORKSPACE, ...FAVORITES, ...PROJECT]);
});

test("S2: a newcomer opens /, which sends him to the onboarding: it asks for his workspaces, as the app does, and no more", async ({
  api,
  signedInPage,
}, testInfo) => {
  const page = await signedInPage(await register(api, emailFor(testInfo)));
  const watch = await watchPage(page);
  const requests = followRequests(page, {});
  await page.goto("/");
  await expectArrival(page, "/onboarding");
  await expect(page.getByText("Create your profile.")).toBeVisible();
  await expectExactly(page, watch, requests, APP);
});

test("S2: a member of a workspace opens his profile's settings directly: they ask for his workspaces, as the app does, which their sidebar lists, and no more", async ({
  api,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug: slugFor(testInfo) });
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  const requests = followRequests(page, {});
  await page.goto("/settings/profile/general");
  await expect(page.getByRole("link", { name: "Acme" })).toBeVisible();
  await expectExactly(page, watch, requests, APP);
});

for (const identity of ["member", "guest", "project non-member"] as const) {
  test(`S2 (detail): public-project ${identity} receives exactly the permitted detail or its 404/403 refusal`, async ({
    api,
    signedInPage,
    browserName,
  }, info) => {
    const { slug, project, tokens } = await acme(api, info);
    expect(
      (await changeProject(api, tokens.admin.access_token, project.id, { guest_view_all_features: false })).status
    ).toBe(200);
    const issue = await createIssue(api, tokens.admin.access_token, project.id, {
      name: "S2 visible only with a grant",
    });
    const page = await signedInPage(tokens[identity]);
    const watch = await watchPage(page);
    const path = `/api/v0/workspaces/${slug}/issues/WEB-${issue.sequence_id}`;
    const response = await answerTo(page, "GET", path, () =>
      page.goto(`/${slug}/browse/WEB-${issue.sequence_id}`).then(() => undefined)
    );
    const status = identity === "member" ? 200 : identity === "guest" ? 404 : 403;
    expect(response.status()).toBe(status);
    if (identity === "member") await expect(issueTitle(page)).toHaveValue(issue.name);
    else {
      await expect(page.getByRole("alert")).toContainText(
        identity === "guest" ? "The work item does not exist, or you cannot see it." : "Your role does not allow this."
      );
      await expect(page.getByText(issue.name, { exact: true })).toHaveCount(0);
      await expect(issueTitle(page)).toHaveCount(0);
    }
    await expectListPageQuiet(page, watch, {
      failures: status === 200 ? [] : [`${status} GET ${path}`],
      errors:
        (browserName === "chromium" || browserName === "webkit") && status !== 200
          ? [
              `Failed to load resource: the server responded with a status of ${status} (${status === 404 ? "Not Found" : "Forbidden"})`,
            ]
          : [],
    });
  });
}
