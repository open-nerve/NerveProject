import {
  addProjectMembers,
  amidAnotherWorkspace,
  archiveProject,
  changeRole,
  createLabel,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
} from "../../fixtures/api";
import { expectLabels, expectMember, expectProjectCreated, type LabelRow } from "../../fixtures/assert/project";
import { expectProjectDeleted } from "../../fixtures/assert/project-deletion";
import { accountId, bearer, emailFor, registeredPAT } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import type { Database } from "../../fixtures/db";
import {
  closedByComposingEscape,
  closedByEscape,
  enabledWithin,
  modalDialog,
  pageBehindHidden,
} from "../../fixtures/dialogs";
import { furnishIssueRows, furnishPlanningRows } from "../../fixtures/furnish";
import { cancelButton, deleteButton } from "../../fixtures/locators/controls";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { answerTo, registerOnboarded, sentHeld } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { anotherBrowser } from "../../fixtures/workspace-pages";

// P4, archiving, unarchiving and deleting a project (M3 design 2, 3.6, 3.19): through the API, and through the
// project's settings and the archived projects (7.6).

/** The names of the projects of slug that the caller of token lists; archived: the archived ones. */
async function listed(api: Api, token: string, slug: string, archived = false): Promise<string[]> {
  const { data, error, response } = await api.GET("/api/v0/workspaces/{slug}/projects", {
    params: { path: { slug }, query: { archived } },
    headers: bearer(token),
  });
  expect(response.status, `list ${slug}'s projects: ${JSON.stringify(error)}`).toBe(200);
  return (data?.data ?? []).map((p) => p.name);
}

/** POST /api/v0/projects/{project_id}/{action}, which must be 200: the project's archived_at. */
async function act(api: Api, token: string, id: string, action: "archive" | "unarchive"): Promise<string | null> {
  const init = { params: { path: { project_id: id } }, headers: bearer(token) };
  const { data, error, response } =
    action === "archive"
      ? await api.POST("/api/v0/projects/{project_id}/archive", init)
      : await api.POST("/api/v0/projects/{project_id}/unarchive", init);
  expect(response.status, `${action} ${id}: ${JSON.stringify(error)}`).toBe(200);
  return data?.archived_at ?? null;
}

/**
 * Every operation on the project of id by the caller of token, each once: reading, changing, archiving, unarchiving
 * and deleting it, listing and adding its members (the account of memberId), joining it, reading and changing his
 * display settings in it. Each answer's status and code, in that order.
 */
async function onProject(api: Api, token: string, id: string, memberId: string): Promise<unknown[]> {
  const init = { params: { path: { project_id: id } }, headers: bearer(token) };
  const answers = await Promise.all([
    api.GET("/api/v0/projects/{project_id}", init),
    api.PATCH("/api/v0/projects/{project_id}", { ...init, body: { name: "Site" } }),
    api.POST("/api/v0/projects/{project_id}/archive", init),
    api.POST("/api/v0/projects/{project_id}/unarchive", init),
    api.DELETE("/api/v0/projects/{project_id}", init),
    api.GET("/api/v0/projects/{project_id}/members", init),
    api.POST("/api/v0/projects/{project_id}/members", {
      ...init,
      body: { members: [{ member_id: memberId, role: 15 }] },
    }),
    api.POST("/api/v0/projects/{project_id}/join", init),
    api.GET("/api/v0/me/projects/{project_id}/preferences", init),
    api.PATCH("/api/v0/me/projects/{project_id}/preferences", { ...init, body: { sort_order: 1 } }),
  ]);
  return answers.map(({ error, response }) => ({ status: response.status, code: error?.code }));
}

/** Whether the project is archived as stored, and who changed it last. */
async function archiving(db: Database, id: string): Promise<unknown> {
  const [row] = await db.query(
    `SELECT p.archived_at IS NOT NULL AS archived, p.archived_at IS NOT DISTINCT FROM p.updated_at OR p.archived_at IS NULL AS at_its_change,
            u.email AS by
       FROM projects p JOIN users u ON u.id = p.updated_by_id WHERE p.id = $1`,
    [id]
  );
  return row;
}

test("P4 (API): the admin archives, restores and deletes a project", async ({ api, db }, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = (await registeredPAT(api, adminEmail)).token;
  const memberEmail = emailFor(testInfo, "member");
  const member = (await registeredPAT(api, memberEmail)).token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin, { name: "Acme", slug, timezone: "UTC" });
  await inviteAndAccept(api, admin, slug, { email: memberEmail, token: member }, 15);
  const memberId = await accountId(api, member);
  const { ops, web } = await test.step("Web goes before Ops in the admin's sidebar: Ops 65535, Web 55535", async () => {
    // The member joins Web, which is public, so that each table under it has his row too, and his membership and
    // his display settings are his own writing, which the deletion must write again as the admin's.
    const { ops, web } = await amidAnotherWorkspace(api, admin, testInfo, async () => {
      const made = {
        ops: await createProject(api, admin, slug, { name: "Ops", identifier: "OPS" }),
        web: await createProject(api, admin, slug, { name: "Web", identifier: "WEB" }),
      };
      const joined = await api.POST("/api/v0/projects/{project_id}/join", {
        params: { path: { project_id: made.web.id } },
        headers: bearer(member),
      });
      expect(joined.response.status, `the member joins Web: ${JSON.stringify(joined.error)}`).toBe(200);
      return made;
    });
    await expectMember(db, web.id, memberEmail, { role: 15, is_active: true, sort_order: 65535, by: memberEmail });
    expect(await act(api, admin, web.id, "archive")).toEqual(expect.any(String));
    expect(await archiving(db, web.id)).toEqual({ archived: true, at_its_change: true, by: adminEmail });
    expect(await listed(api, admin, slug)).toEqual(["Ops"]);
    expect(await listed(api, admin, slug, true)).toEqual(["Web"]);
    const refused = await api.PATCH("/api/v0/projects/{project_id}", {
      params: { path: { project_id: web.id } },
      body: { name: "Site" },
      headers: bearer(admin),
    });
    expect({ status: refused.response.status, code: refused.error?.code }).toEqual({
      status: 409,
      code: "project.archived",
    });
    expect(await act(api, admin, web.id, "unarchive")).toBeNull();
    expect(await archiving(db, web.id)).toEqual({ archived: false, at_its_change: true, by: adminEmail });
    expect(await listed(api, admin, slug)).toEqual(["Web", "Ops"]);
    expect(await listed(api, admin, slug, true)).toEqual([]);
    expect(await act(api, admin, web.id, "archive")).toEqual(expect.any(String));
    return { ops, web };
  });
  await test.step("The member drags the archived Web in his sidebar, as in any project (M3 design 3.19)", async () => {
    const dragged = await api.PATCH("/api/v0/me/projects/{project_id}/preferences", {
      params: { path: { project_id: web.id } },
      body: { sort_order: 25535 },
      headers: bearer(member),
    });
    expect(dragged.response.status, `the member drags Web: ${JSON.stringify(dragged.error)}`).toBe(200);
    await expectMember(db, web.id, memberEmail, { role: 15, is_active: true, sort_order: 25535, by: memberEmail });
  });
  const label = (name: string, parent: string | null, sort_order: number, deleted: boolean): LabelRow => ({
    name,
    color: "",
    parent,
    sort_order,
    deleted,
    by: adminEmail,
  });
  const bug = await test.step("The admin labels the archived Web, as any project (M3 design 3.19)", async () => {
    // Bug, UI under Bug, and Feature, which he deletes before Web.
    const bug = await createLabel(api, admin, web.id, { name: "Bug" });
    await createLabel(api, admin, web.id, { name: "UI", parent_id: bug.id });
    const feature = await createLabel(api, admin, web.id, { name: "Feature" });
    const removed = await api.DELETE("/api/v0/labels/{label_id}", {
      params: { path: { label_id: feature.id } },
      headers: bearer(admin),
    });
    expect(removed.response.status, `delete Feature: ${JSON.stringify(removed.error)}`).toBe(204);
    await expectLabels(db, web.id, [
      label("Bug", null, 65535, false),
      label("UI", "Bug", 75535, false),
      label("Feature", null, 85535, true),
    ]);
    return bug;
  });

  await test.step("The member creates a work item in Web, assigned to him and labelled Bug, while it is unarchived", async () => {
    // An archived project takes none (M4 design 3.8). Its rows are his own writing, which the deletion must write
    // again as the admin's. His second work item is assigned to the admin, Web's admin, whom it notifies.
    expect(await act(api, admin, web.id, "unarchive")).toBeNull();
    const planning = await furnishPlanningRows(api, admin, web.id);
    await furnishIssueRows(api, db, member, slug, web.id, memberId, await accountId(api, admin), bug.id, planning);
    expect(await act(api, admin, web.id, "archive")).toEqual(expect.any(String));
  });
  await test.step("An archived project is deleted as any other", async () => {
    const deleted = await api.DELETE("/api/v0/projects/{project_id}", {
      params: { path: { project_id: web.id } },
      headers: bearer(admin),
    });
    expect(deleted.response.status, `delete Web: ${JSON.stringify(deleted.error)}`).toBe(204);
    await expectProjectDeleted(db, web.id, adminEmail, ["user_favorites"]);
  });
  await test.step("Its labels are deleted with it; Feature, deleted before, keeps its moment", async () => {
    await expectLabels(db, web.id, [
      label("Bug", null, 65535, true),
      label("UI", "Bug", 75535, true),
      label("Feature", null, 85535, true),
    ]);
    expect(
      await db.query(
        `SELECT l.name, l.deleted_at < p.deleted_at AS before_web
         FROM labels l JOIN projects p ON p.id = l.project_id WHERE p.id = $1 ORDER BY l.sort_order`,
        [web.id]
      ),
      "when Web's labels were deleted"
    ).toEqual([
      { name: "Bug", before_web: false },
      { name: "UI", before_web: false },
      { name: "Feature", before_web: true },
    ]);
  });
  await test.step("Every operation on it is refused as on a project that does not exist, its admin's too", async () => {
    expect(await onProject(api, admin, web.id, memberId)).toEqual(
      Array(10).fill({ status: 404, code: "project.not_found" })
    );
    expect(await listed(api, admin, slug)).toEqual(["Ops"]);
    expect(await listed(api, admin, slug, true)).toEqual([]);
  });

  await test.step("WEB is free again", async () => {
    // The new Web goes before Ops, at 55535: the deleted Web's place, 55535, no longer counts.
    const again = await createProject(api, admin, slug, { name: "Web", identifier: "WEB" });
    const row = { name: "Web", identifier: "WEB", description: "", network: 2, timezone: "UTC", logo_props: {} };
    expect(
      await expectProjectCreated(db, slug, row, adminEmail, null, [{ email: adminEmail, sort_order: 55535 }])
    ).toBe(again.id);
    expect(
      await expectProjectCreated(db, slug, { ...row, name: "Ops", identifier: "OPS" }, adminEmail, null, [
        { email: adminEmail, sort_order: 65535 },
      ])
    ).toBe(ops.id);
  });
});

test("P4 (page): the admin archives a project, a workspace admin restores it, and the admin deletes it", async ({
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
  // wes is Web's member, and then acme's admin: nerve lets him archive, restore and delete Web (M3 design 3.4).
  const wesEmail = emailFor(testInfo, "wes");
  const wes = await registerOnboarded(api, wesEmail);
  await inviteAndAccept(api, admin.access_token, slug, { email: wesEmail, token: wes.access_token }, 15);
  const wesId = await accountId(api, wes.access_token);
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  await createProject(api, admin.access_token, slug, { name: "Ops", identifier: "OPS" });
  await addProjectMembers(api, admin.access_token, web.id, [{ member_id: wesId, role: 15 }]);
  await changeRole(api, admin.access_token, slug, wesId, 20);
  const general = `/${slug}/settings/projects/${web.id}`;
  const { page, watch } =
    await test.step("Web has a row in each table its deletion writes (expectProjectDeleted)", async () => {
      // Its label Bug too, and a work item assigned to wes and labelled Bug, and a second one assigned to wes, which
      // notifies him.
      const bug = await createLabel(api, admin.access_token, web.id, { name: "Bug" });
      const planning = await furnishPlanningRows(api, admin.access_token, web.id);
      await furnishIssueRows(api, db, admin.access_token, slug, web.id, wesId, wesId, bug.id, planning);
      const page = await signedInPage(admin);
      const watch = await watchPage(page);
      await page.goto(general);
      return { page, watch };
    });
  await test.step("An Escape that ends an input method's composition in the deletion's name field is the input method's", async () => {
    // The dialog stays open, and a plain Escape still closes it. While it is open the page behind it is inert and
    // hidden; closed, the page is back, and so is the focus, on the button that opened it. Each dialog is named by
    // its title.
    const opener = deleteButton(page);
    await opener.click();
    await expect(modalDialog(page)).toHaveAccessibleName("Delete project");
    await page.locator("#projectName").fill("We");
    expect(await pageBehindHidden(page)).toBe(true);
    expect(await closedByComposingEscape(page.locator("#projectName"))).toBe(false);
    expect(await closedByEscape(page)).toBe(true);
    expect(await pageBehindHidden(page)).toBe(false);
    await expect(opener).toBeFocused();
  });
  await test.step("The admin archives Web", async () => {
    // The dialog cannot be closed, nor Web archived twice, and the page stays, until nerve has archived it.
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(modalDialog(page)).toHaveAccessibleName("Archive Web");
    const archive = await sentHeld(page, "POST", `/api/v0/projects/${web.id}/archive`, () =>
      page.getByRole("dialog").getByRole("button", { name: "Archive" }).click()
    );
    await expect(cancelButton(page.getByRole("dialog"))).toBeDisabled();
    expect(await enabledWithin(page.getByRole("dialog").getByRole("button", { name: "Archiving" }))).toBe(false);
    expect(await closedByEscape(page)).toBe(false);
    expect(new URL(page.url()).pathname).toBe(general);
    expect((await archive.release()).status()).toBe(200);
    await expectArrival(page, `/${slug}/projects`);
    await expect(page.getByText("Web has been archived successfully")).toBeVisible();
    const sidebar = mainSidebar(page);
    await expect(sidebar.getByText("Ops", { exact: true })).toBeVisible();
    await expect(sidebar.getByText("Web", { exact: true })).toHaveCount(0);
    expect(await archiving(db, web.id)).toEqual({ archived: true, at_its_change: true, by: adminEmail });
  });

  const { theOtherAdmin, wesWatch } =
    await test.step("wes restores it from the archived projects, which offer it him as they do its admins", async () => {
      const theOtherAdmin = await anotherBrowser(browser, baseURL ?? "", wes);
      const wesWatch = await watchPage(theOtherAdmin.page);
      await theOtherAdmin.page.goto(`/${slug}/projects/archives`);
      // the card's button: the card's menu, in a portal of its own, has one too
      await theOtherAdmin.page.getByRole("main").getByRole("button", { name: "Restore" }).click();
      await expect(modalDialog(theOtherAdmin.page)).toHaveAccessibleName("Restore Web");
      const restored = await answerTo(theOtherAdmin.page, "POST", `/api/v0/projects/${web.id}/unarchive`, () =>
        theOtherAdmin.page.getByRole("dialog").getByRole("button", { name: "Restore" }).click()
      );
      expect(restored.status()).toBe(200);
      await expectArrival(theOtherAdmin.page, `/${slug}/projects`);
      await expect(theOtherAdmin.page.getByText("You can find Web in your projects.")).toBeVisible();
      expect(await archiving(db, web.id)).toEqual({ archived: false, at_its_change: true, by: wesEmail });
      return { theOtherAdmin, wesWatch };
    });
  await test.step("Web's settings offer him archiving and deleting it, as they do its admins", async () => {
    await theOtherAdmin.page.goto(`/${slug}/settings/projects/${web.id}`);
    await expect(theOtherAdmin.page.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
    await expect(deleteButton(theOtherAdmin.page)).toBeVisible();
    expect([wesWatch.apiFailures, wesWatch.oldApiRequests, wesWatch.pageErrors]).toEqual([[], [], []]);
  });
  await test.step("Two loads: the archived projects, and Web's settings", async () => {
    await expectQuietConsole(theOtherAdmin.page, wesWatch);
    await theOtherAdmin.close();
  });

  await test.step("Archived again, Web is deleted from the archived projects, by its name and the words that confirm it", async () => {
    // Not before both; the dialog cannot be closed, nor Web deleted twice, until nerve has deleted it, and the
    // page stays where it is, the archived projects, without Web.
    await archiveProject(api, admin.access_token, web.id);
    const archives = `/${slug}/projects/archives`;
    await page.goto(archives);
    await deleteButton(page.getByRole("main")).click();
    await page.locator("#projectName").fill("Web");
    await expect(page.getByRole("button", { name: "Delete project" })).toBeDisabled();
    // the hint names the words to type, as the dialog compares them
    await expect(page.locator("#confirmDelete")).toHaveAttribute("placeholder", "Enter “delete my project”");
    await page.locator("#confirmDelete").fill("delete my project");
    const deleting = await sentHeld(page, "DELETE", `/api/v0/projects/${web.id}`, () =>
      page.getByRole("button", { name: "Delete project" }).click()
    );
    await expect(cancelButton(page.getByRole("dialog"))).toBeDisabled();
    expect(await enabledWithin(page.getByRole("dialog").getByRole("button", { name: "Deleting" }))).toBe(false);
    expect(await closedByEscape(page)).toBe(false);
    expect((await deleting.release()).status()).toBe(204);
    await expect(page.getByRole("heading", { name: "Delete project" })).toHaveCount(0);
    await expect(page.getByText("Project deleted successfully.")).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: "Restore" })).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(archives);
    await expectProjectDeleted(db, web.id, adminEmail, ["user_favorites"]);
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  });
  await test.step("Two loads: the settings, and the archived projects; the archiving's landing navigates within the app", async () => {
    await expectQuietConsole(page, watch);
  });
});
