import type { Locator, Page, Response } from "@playwright/test";

import {
  addProjectMembers,
  amidAnotherWorkspace,
  changeProject,
  changeProjectPreferences,
  changeWorkspacePreferences,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
  type ProjectPreferences,
  type ProjectPreferencesUpdate,
} from "../../fixtures/api";
import { accountId, bearer, emailFor, registeredPAT } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import type { Database } from "../../fixtures/db";
import { closedWithin, modalDialog, shownWithin } from "../../fixtures/dialogs";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { expectActive } from "../../fixtures/menus";
import { dragOnto } from "../../fixtures/project-pages";
import { answerTo, holdAnswer, registerOnboarded, sentTo } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { anotherBrowser } from "../../fixtures/workspace-pages";

// P8, a member's display settings in a project (M3 design 2, 3.18): through the API, and through the project's header
// and the sidebar (7.6).

const issueDefaults = {
  filters: {},
  display_filters: {
    layout: "list",
    group_by: null,
    sub_group_by: null,
    order_by: "-created_at",
    sub_issue: true,
    show_empty_groups: true,
    calendar: { layout: "month", show_weekends: false },
  },
  display_properties: {
    assignee: true,
    start_date: true,
    due_date: true,
    labels: true,
    key: true,
    priority: true,
    state: true,
    sub_issue_count: true,
    link: true,
    attachment_count: true,
    created_on: true,
    updated_on: true,
    cycle: true,
    modules: true,
  },
} satisfies Pick<ProjectPreferences, "filters" | "display_filters" | "display_properties">;

/** GET /api/v0/me/projects/{project_id}/preferences, which must be 200. */
async function read(api: Api, token: string, id: string): Promise<unknown> {
  const { data, error, response } = await api.GET("/api/v0/me/projects/{project_id}/preferences", {
    params: { path: { project_id: id } },
    headers: bearer(token),
  });
  expect(response.status, `read the settings in ${id}: ${JSON.stringify(error)}`).toBe(200);
  return data;
}

/** The account of email's display settings in the project as stored, and who wrote them last. */
async function stored(db: Database, id: string, email: string): Promise<unknown[]> {
  return db.query(
    `SELECT s.preferences, s.sort_order, b.email AS by
       FROM project_user_properties s JOIN users u ON u.id = s.user_id JOIN users b ON b.id = s.updated_by_id
      WHERE s.project_id = $1 AND u.email = $2 AND s.deleted_at IS NULL`,
    [id, email]
  );
}

/** The tab of name in the project's header on page: a link outside the sidebar, which has links of the same names. */
function tabOf(page: Page, name: string): Locator {
  return page.locator("xpath=//a[not(ancestor::aside)]").filter({ hasText: new RegExp(`^${name}$`) });
}

/**
 * Opens the menu of the tab of name in the project's header on page, which it has once nerve has given the caller's
 * tab bar: resolves with the menu's "Set as default".
 */
async function menuOf(page: Page, name: string): Promise<Locator> {
  const setAsDefault = page.getByRole("menuitem", { name: "Set as default" });
  await expect(async () => {
    await tabOf(page, name).click({ button: "right" });
    await expect(setAsDefault).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 5_000 });
  return setAsDefault;
}

/** The quick actions' button of the project's header on page: the sidebar's projects have one each too. */
function headerActions(page: Page): Locator {
  return page
    .getByRole("button", { name: "Toggle quick actions menu" })
    .and(page.locator("xpath=//*[not(ancestor::aside)]"));
}

/** The projects of page's sidebar, in its order. */
function sidebarOrder(page: Page): Locator {
  return mainSidebar(page).locator('[id^="sidebar-"][id$="-JOINED"]');
}

/** The project of id in page's sidebar. */
function inSidebar(page: Page, id: string): Locator {
  return mainSidebar(page).locator(`[id="sidebar-${id}-JOINED"]`);
}

/**
 * Drags the project of id in page's sidebar onto the one of onto by its handle, its first button, which shows while
 * the pointer is over the project (dragOnto). Resolves with the body page sends and nerve's answer.
 */
function dragInSidebar(page: Page, id: string, onto: string): Promise<{ body: unknown; answer: Response }> {
  const project = inSidebar(page, id);
  return sentTo(page, "PATCH", `/api/v0/me/projects/${id}/preferences`, () =>
    dragOnto(page, project, project.locator("button").first(), inSidebar(page, onto))
  );
}

// The admin opens a project on its modules tab, moves views under more and drags it first in his sidebar, which lasts;
// an unknown or the work items tab changes nothing; his member's settings stay his own.
test("P8 (API): the admin sets the tab a project opens on, its tab bar and its place in his sidebar", async ({
  api,
  db,
}, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = (await registeredPAT(api, adminEmail)).token;
  const memberEmail = emailFor(testInfo, "member");
  const member = (await registeredPAT(api, memberEmail)).token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin, { name: "Acme", slug });
  await inviteAndAccept(api, admin, slug, { email: memberEmail, token: member }, 15);
  const { web, memberSettings, tabs } =
    await test.step("The admin's sidebar: Wiki 35535, Docs 45535, Web 55535, Ops 65535", async () => {
      // Web is neither the first nor the last made, so that each settings row the admin reads or writes must be his
      // own in Web, whichever row the database reads first.
      const web = await amidAnotherWorkspace(api, admin, testInfo, async () => {
        await createProject(api, admin, slug, { name: "Ops", identifier: "OPS" });
        const made = await createProject(api, admin, slug, { name: "Web", identifier: "WEB" });
        await createProject(api, admin, slug, { name: "Docs", identifier: "DOCS" });
        await createProject(api, admin, slug, { name: "Wiki", identifier: "WIKI" });
        await addProjectMembers(api, admin, made.id, [{ member_id: await accountId(api, member), role: 15 }]);
        return made;
      });
      const memberSettings: ProjectPreferences = {
        ...issueDefaults,
        navigation: { default_tab: "work_items", hide_in_more_menu: [] },
        sort_order: 65535,
      };
      expect(await read(api, admin, web.id)).toEqual({ ...memberSettings, sort_order: 55535 });
      const tabs: ProjectPreferences = {
        ...issueDefaults,
        navigation: { default_tab: "modules", hide_in_more_menu: ["views"] },
        sort_order: 55535,
      };
      expect(await changeProjectPreferences(api, admin, web.id, { navigation: tabs.navigation })).toEqual({
        status: 200,
        preferences: tabs,
      });
      return { web, memberSettings, tabs };
    });
  const first = { ...tabs, sort_order: 25535 };
  await test.step("Dragged before Wiki (35535)", async () => {
    expect(await changeProjectPreferences(api, admin, web.id, { sort_order: 25535 })).toEqual({
      status: 200,
      preferences: first,
    });
  });
  const row =
    await test.step("After a refresh the page reads them again, and the sidebar lists Web first", async () => {
      expect(await read(api, admin, web.id)).toEqual(first);
      const { data } = await api.GET("/api/v0/workspaces/{slug}/projects", {
        params: { path: { slug } },
        headers: bearer(admin),
      });
      expect(data?.data.map((p) => p.name)).toEqual(["Web", "Wiki", "Docs", "Ops"]);
      const row = [{ preferences: { navigation: first.navigation }, sort_order: 25535, by: adminEmail }];
      expect(await stored(db, web.id, adminEmail)).toEqual(row);
      return row;
    });

  await test.step("Each refused, all at once: none writes", async () => {
    const refusals: { body: ProjectPreferencesUpdate; field: string }[] = [
      {
        // A tab the contract does not name: the client's types would not send it.
        body: { navigation: { default_tab: "pages", hide_in_more_menu: [] } } as unknown as ProjectPreferencesUpdate,
        field: "navigation.default_tab",
      },
      {
        body: { navigation: { default_tab: "cycles", hide_in_more_menu: ["work_items"] } },
        field: "navigation.hide_in_more_menu[0]",
      },
    ];
    expect(
      await Promise.all(refusals.map(({ body }) => changeProjectPreferences(api, admin, web.id, body))),
      "the refusals"
    ).toEqual(
      refusals.map(({ field }) => ({
        status: 422,
        code: "validation_failed",
        errors: [{ field, code: "invalid_format" }],
      }))
    );
    expect(await stored(db, web.id, adminEmail)).toEqual(row);
  });

  await test.step("Saved issue-list settings round-trip through the API and the three real JSONB columns", async () => {
    const display: ProjectPreferences["display_filters"] = {
      ...issueDefaults.display_filters,
      layout: "calendar",
      sub_issue: false,
      group_by: "priority",
      calendar: { layout: "week", show_weekends: true },
    };
    const properties = { ...issueDefaults.display_properties, link: false, assignee: false };
    const saved = {
      ...first,
      filters: { priority: ["high"], label_id: [] },
      display_filters: display,
      display_properties: properties,
    };
    expect(await changeProjectPreferences(api, admin, web.id, saved)).toEqual({ status: 200, preferences: saved });
    expect(await read(api, admin, web.id)).toEqual(saved);
    expect(
      await db.query(
        `SELECT filters, display_filters, display_properties FROM project_user_properties
     WHERE project_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [web.id, await accountId(api, admin)]
      )
    ).toEqual([{ filters: saved.filters, display_filters: display, display_properties: properties }]);
    expect(await changeProjectPreferences(api, admin, web.id, { filters: {} })).toEqual({
      status: 200,
      preferences: { ...saved, filters: {} },
    });
  });

  await test.step("The member's settings in Web are his own, as the admin's addition made them", async () => {
    expect(await read(api, member, web.id)).toEqual(memberSettings);
    expect(await stored(db, web.id, memberEmail)).toEqual([
      { preferences: { navigation: memberSettings.navigation }, sort_order: 65535, by: adminEmail },
    ]);
  });
});

test("P8 (page): the admin sets the tab a project opens on, its tab bar and its place in his sidebar", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = await registerOnboarded(api, adminEmail);
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  const { ops, web, docs } = await test.step("His sidebar: Docs 45535, Web 55535, Ops 65535", async () => {
    // Web shows its modules and its views: its header has their tabs.
    const ops = await createProject(api, admin.access_token, slug, { name: "Ops", identifier: "OPS" });
    const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
    const docs = await createProject(api, admin.access_token, slug, { name: "Docs", identifier: "DOCS" });
    const shown = await changeProject(api, admin.access_token, web.id, { module_view: true, issue_views_view: true });
    expect(shown.status).toBe(200);
    return { ops, web, docs };
  });
  await test.step("His projects' navigation is the tabbed one, whose project pages have a header of tabs (W8)", async () => {
    await changeWorkspacePreferences(api, admin.access_token, slug, { navigation_control_preference: "TABBED" });
  });
  const gusEmail = emailFor(testInfo, "gus");
  const settings = `/api/v0/me/projects/${web.id}/preferences`;
  const { gus, page, watch, tab } = await test.step("Gus, acme's guest, is Web's guest and then Docs'", async () => {
    // His sidebar is Docs 55535, Web 65535. nerve lets a project's guests change their tab bar and their sidebar
    // as it lets its admins (project_preferences.update).
    const gus = await registerOnboarded(api, gusEmail);
    await inviteAndAccept(api, admin.access_token, slug, { email: gusEmail, token: gus.access_token }, 5);
    const gusId = await accountId(api, gus.access_token);
    await addProjectMembers(api, admin.access_token, web.id, [{ member_id: gusId, role: 5 }]);
    await addProjectMembers(api, admin.access_token, docs.id, [{ member_id: gusId, role: 5 }]);
    await changeWorkspacePreferences(api, gus.access_token, slug, { navigation_control_preference: "TABBED" });
    const page = await signedInPage(admin);
    const watch = await watchPage(page);
    const tab = (name: string) => tabOf(page, name);
    return { gus, page, watch, tab };
  });
  await test.step("Until nerve has given his tab bar a tab has no menu", async () => {
    // A change made to nerve's default would replace his tab bar.
    const release = await holdAnswer(page, "GET", settings, 2);
    await page.goto(`/${slug}/projects/${web.id}/issues`);
    await tab("Modules").click({ button: "right" });
    expect(await shownWithin(page.getByRole("menuitem", { name: "Set as default" }))).toBe(false);
    expect((await answerTo(page, "GET", settings, release)).status()).toBe(200);
    const setAsDefault = await menuOf(page, "Modules");
    const defaulted = await sentTo(page, "PATCH", settings, () => setAsDefault.click());
    expect([defaulted.answer.status(), defaulted.body]).toEqual([
      200,
      { navigation: { default_tab: "modules", hide_in_more_menu: [] } },
    ]);
    await expect(page.getByText("Default tab updated successfully.")).toBeVisible();
  });
  await test.step("The second change is made to the tab bar nerve answered the first with", async () => {
    await tab("Views").click({ button: "right" });
    const hidden = await sentTo(page, "PATCH", settings, () =>
      page.getByRole("menuitem", { name: "Hide in more menu" }).click()
    );
    expect([hidden.answer.status(), hidden.body]).toEqual([
      200,
      { navigation: { default_tab: "modules", hide_in_more_menu: ["views"] } },
    ]);
    await expect(tab("Views")).toHaveCount(0);
  });

  const order = sidebarOrder(page);
  await test.step("He drags Ops, third in his sidebar, onto Docs, the first, by its handle: Ops goes a step before Docs", async () => {
    await expect(order).toHaveText([/Docs/, /Web/, /Ops/]);
    const moved = await dragInSidebar(page, ops.id, docs.id);
    expect([moved.answer.status(), moved.body]).toEqual([200, { sort_order: 35535 }]);
    await expect(order).toHaveText([/Ops/, /Docs/, /Web/]);
  });

  await test.step("After a refresh: the same order; Web opens on its modules, and its views are under more", async () => {
    await page.reload();
    await expect(order).toHaveText([/Ops/, /Docs/, /Web/]);
    await expect(inSidebar(page, web.id).locator("a").first()).toHaveAttribute(
      "href",
      `/${slug}/projects/${web.id}/modules`
    );
    // the header's tabs show (the first Modules: the header measures the tabs it shows by hidden copies of them)
    await expect(tab("Modules").first()).toBeVisible();
    await expect(tab("Views")).toHaveCount(0);
    expect(await stored(db, web.id, adminEmail)).toEqual([
      {
        preferences: { navigation: { default_tab: "modules", hide_in_more_menu: ["views"] } },
        sort_order: 55535,
        by: adminEmail,
      },
    ]);
    expect(await stored(db, ops.id, adminEmail)).toEqual([
      {
        preferences: { navigation: { default_tab: "work_items", hide_in_more_menu: [] } },
        sort_order: 35535,
        by: adminEmail,
      },
    ]);
    await expect.poll(() => watch.apiRequests).toContain(`GET /api/v0/me/projects/${web.id}/preferences`);
    await expect.poll(() => watch.apiRequests).toContain(`GET /api/v0/projects/${web.id}/issues`);
    await expect.poll(() => watch.apiFailures).toEqual([]);
    expect([watch.cspViolations, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch, { errors: [] });
  });
  await test.step("The header's more menu, by the keyboard: Enter on its button, which is named, opens it on Views", async () => {
    // The arrow keys reach its actions, each named by it and shown as it is reached; Enter on Views opens its
    // page.
    const more = page.getByRole("button", { name: "More tabs", exact: true });
    await more.press("Enter");
    const views = page.getByRole("menuitem", { name: "Views", exact: true });
    await expect(views).toHaveAttribute("href", `/${slug}/projects/${web.id}/views`);
    await expectActive(views);
    const showViews = page.getByRole("menuitem", { name: "Show Views", exact: true });
    await page.keyboard.press("ArrowDown");
    await expectActive(showViews);
    await expect(showViews).toHaveCSS("opacity", "1");
    const viewsDefault = page.getByRole("menuitem", { name: "Set Views as default", exact: true });
    await page.keyboard.press("ArrowDown");
    await expectActive(viewsDefault);
    await expect(viewsDefault).toHaveCSS("opacity", "1");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expectActive(views);
    await page.keyboard.press("Enter");
    await expectArrival(page, `/${slug}/projects/${web.id}/views`);
  });

  const { theGuest, gusWatch } =
    await test.step("Gus is offered the same, on the tabs a guest has (not Modules)", async () => {
      // He makes views the tab Web opens on, by its tab's menu, and drags Web, second in his sidebar, a step before
      // Docs.
      const theGuest = await anotherBrowser(browser, baseURL ?? "", gus);
      const gusWatch = await watchPage(theGuest.page);
      await theGuest.page.goto(`/${slug}/projects/${web.id}/issues`);
      const gusDefault = await menuOf(theGuest.page, "Views");
      const gusDefaulted = await sentTo(theGuest.page, "PATCH", settings, () => gusDefault.click());
      expect([gusDefaulted.answer.status(), gusDefaulted.body]).toEqual([
        200,
        { navigation: { default_tab: "views", hide_in_more_menu: [] } },
      ]);
      await expect(theGuest.page.getByText("Default tab updated successfully.")).toBeVisible();
      await expect(sidebarOrder(theGuest.page)).toHaveText([/Docs/, /Web/]);
      const gusMoved = await dragInSidebar(theGuest.page, web.id, docs.id);
      expect([gusMoved.answer.status(), gusMoved.body]).toEqual([200, { sort_order: 45535 }]);
      await expect(sidebarOrder(theGuest.page)).toHaveText([/Web/, /Docs/]);
      expect(await stored(db, web.id, gusEmail)).toEqual([
        {
          preferences: { navigation: { default_tab: "views", hide_in_more_menu: [] } },
          sort_order: 45535,
          by: gusEmail,
        },
      ]);
      await expect.poll(() => gusWatch.apiRequests).toContain(`GET /api/v0/me/projects/${web.id}/preferences`);
      await expect.poll(() => gusWatch.apiRequests).toContain(`GET /api/v0/projects/${web.id}/issues`);
      await expect.poll(() => gusWatch.apiFailures).toEqual([]);
      expect([gusWatch.cspViolations, gusWatch.oldApiRequests, gusWatch.pageErrors]).toEqual([[], [], []]);
      await expectQuietConsole(theGuest.page, gusWatch, { errors: [] });
      return { theGuest, gusWatch };
    });
  await test.step("His sidebar's Docs, under the same layout as Web's work items, offers a guest his leaving in its header", async () => {
    // Asked, it ends as a Back takes him to Web's work items, rather than ask it of Web (v0 design 7.7: a
    // project's pages are keyed by it).
    await inSidebar(theGuest.page, docs.id).locator("a").first().click();
    await expectArrival(theGuest.page, `/${slug}/projects/${docs.id}/issues`);
    await headerActions(theGuest.page).click();
    await theGuest.page.getByRole("menuitem", { name: "Leave project" }).click();
    await expect(modalDialog(theGuest.page)).toHaveCount(1);
    await theGuest.page.goBack();
    await expectArrival(theGuest.page, `/${slug}/projects/${web.id}/issues`);
    expect(await closedWithin(theGuest.page)).toBe(true);
    expect(gusWatch.pageErrors).toEqual([]);
    await theGuest.close();
  });
});
