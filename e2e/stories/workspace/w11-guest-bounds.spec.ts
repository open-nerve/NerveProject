import type { Locator, TestInfo } from "@playwright/test";

import { expectArrival, moveToWorkspace, moveWithinApp } from "../../fixtures/addresses";
import {
  addProjectMembers,
  answer,
  createProject,
  createWorkspace,
  invite,
  inviteAndAccept,
  listMembers,
  slugFor,
  type Api,
} from "../../fixtures/api";
import { workspaceTables } from "../../fixtures/assert/catalog";
import { expectMembership, expectMembershipEnded } from "../../fixtures/assert/workspace";
import { accountId, bearer, emailFor } from "../../fixtures/auth";
import { expectNoAddress, expectQuietConsole, watchPage } from "../../fixtures/browser";
import {
  announced,
  closedByEscape,
  closedWithin,
  modalDialog,
  pageBehindHidden,
  shownWithin,
} from "../../fixtures/dialogs";
import { jobsAtRest } from "../../fixtures/jobs";
import { cancelButton } from "../../fixtures/locators/controls";
import { mainSidebar, workspaceMenuButton, workspaceMenuOf } from "../../fixtures/locators/workspace-menu";
import { newAccount, registerOnboarded } from "../../fixtures/people";
import { answerTo, holdAnswer } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { askToEndMembership } from "../../fixtures/workspace-pages";

// W11, a guest's bounds (M3 design 2, 9.2): the permission matrix's backend
// test holds every cell; this story samples four of them through the API, and
// its page version what a guest's pages show him, and his leaving.

// A guest of a workspace may not list its invitations nor create a state in the project he is a guest of, does not see
// a private project he is not a member of, and reads no member's address, his own neither; none of it changes a row of
// the workspace's.
test("W11 (API): a guest of a workspace may read and write only what is his", async ({ api, db }, testInfo) => {
  const admin = await newAccount(api, testInfo, "admin");
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  const gus = await newAccount(api, testInfo, "gus");
  await inviteAndAccept(api, admin.token, slug, gus, 5);
  // Web, public, gus its guest; Secret, private, the admin's alone; an invitation to olga, pending.
  const web = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.token, web.id, [{ member_id: gus.id, role: 5 }]);
  const secret = await createProject(api, admin.token, slug, { name: "Secret", identifier: "SECRET", network: 0 });
  await invite(api, admin.token, slug, [{ email: emailFor(testInfo, "olga"), role: 15 }]);
  // The workspaces and every table whose rows belong to a workspace, whole: none of gus's calls writes a row of them.
  const tables = async () =>
    Object.fromEntries(
      await Promise.all(
        ["workspaces", "workspace_permission_guards", ...(await workspaceTables(db))].map(async (table) => [
          table,
          await db.query(
            `SELECT * FROM ${table} ORDER BY ${table === "workspace_permission_guards" ? "workspace_id, user_id" : "id"}`
          ),
        ])
      )
    );
  await jobsAtRest(db);
  const before = await tables();

  const invitations = await api.GET("/api/v0/workspaces/{slug}/invitations", {
    params: { path: { slug } },
    headers: bearer(gus.token),
  });
  const created = await api.POST("/api/v0/projects/{project_id}/states", {
    params: { path: { project_id: web.id } },
    body: { name: "Review", color: "#8B5CF6", group: "started" },
    headers: bearer(gus.token),
  });
  const read = await api.GET("/api/v0/projects/{project_id}", {
    params: { path: { project_id: secret.id } },
    headers: bearer(gus.token),
  });
  expect(
    [
      answer(invitations.response, invitations.error),
      answer(created.response, created.error),
      answer(read.response, read.error),
    ],
    "gus's listing of acme's invitations, his creation of a state in Web, his reading of Secret"
  ).toEqual([
    { status: 403, code: "forbidden" },
    { status: 403, code: "forbidden" },
    { status: 404, code: "project.not_found" },
  ]);

  // acme's members as gus lists them: no address, his own neither; the admin reads both.
  const addresses = async (token: string) =>
    (await listMembers(api, token, slug)).map((m) => [m.member.id, m.member.email]).toSorted();
  expect(await addresses(gus.token), "acme's members as gus lists them").toEqual(
    [
      [admin.id, null],
      [gus.id, null],
    ].toSorted()
  );
  expect(await addresses(admin.token), "acme's members as the admin lists them").toEqual(
    [
      [admin.id, admin.email],
      [gus.id, gus.email],
    ].toSorted()
  );
  expect(await tables(), "the tables after gus's calls").toEqual(before);
});

/** Acme, the admin's workspace, gus its guest, with its projects Web, gus a guest of it, and Secret, private. */
async function acmeWithGuest(api: Api, testInfo: TestInfo) {
  const [adminEmail, gusEmail] = [emailFor(testInfo, "admin"), emailFor(testInfo, "gus")];
  const [admin, gus] = [await registerOnboarded(api, adminEmail), await registerOnboarded(api, gusEmail)];
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  await inviteAndAccept(api, admin.access_token, slug, { email: gusEmail, token: gus.access_token }, 5);
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.access_token, web.id, [
    { member_id: await accountId(api, gus.access_token), role: 5 },
  ]);
  await createProject(api, admin.access_token, slug, { name: "Secret", identifier: "SECRET", network: 0 });
  return { admin, adminEmail, gus, gusEmail, slug, web };
}

// A guest signs in: his sidebar lists Web, the project he is a guest of, not Secret; the workspace's members page and
// Web's state and label settings tell him he may not see them; no page he opens shows an address, his own neither; the
// workspace menu offers him his leaving, sent once by a double click, its dialog held while it is out, which ends his
// memberships and lands him on the page that creates a workspace.
test("W11 (page): a guest sees his project alone and leaves", async ({ api, db, signedInPage }, testInfo) => {
  const { adminEmail, gus, gusEmail, slug, web } = await acmeWithGuest(api, testInfo);
  const page = await signedInPage(gus);
  const watch = await watchPage(page);
  /** Opens path, and checks that once it shows what is expected no member's address is in the page. */
  const opened = async (path: string, shown: string) => {
    await page.goto(path);
    await expect(page.getByText(shown, { exact: true }).first(), path).toBeVisible();
    await expectNoAddress(page, [adminEmail, gusEmail], path);
  };
  await opened(`/${slug}`, "Web");
  const joined = mainSidebar(page).locator('[id^="sidebar-"][id$="-JOINED"]');
  await expect(joined).toHaveText([/Web/]);
  const denied = "Oops! You are not authorized to view this page";
  await opened(`/${slug}/settings/members`, denied);
  await opened(`/${slug}/settings/projects/${web.id}/states`, denied);
  await opened(`/${slug}/settings/projects/${web.id}/labels`, denied);

  // He leaves with a double click, nerve's answer held: while it is out the dialog cannot be dismissed (Cancel is
  // disabled, Escape leaves it open), and the page sends the leaving once. Leaving ends his memberships, Web's too,
  // and the root lands him on the page that creates a workspace.
  const leaving = { method: "POST", path: `/api/v0/workspaces/${slug}/leave` };
  await workspaceMenuButton(page).click();
  await page.getByRole("menuitem", { name: "Leave workspace", exact: true }).click();
  const leave = modalDialog(page).getByRole("button", { name: "Leave", exact: true });
  await expect(modalDialog(page).getByRole("heading", { name: "Leave workspace?" })).toBeVisible();
  await expect(modalDialog(page)).toHaveAccessibleName("Leave workspace?");
  const release = await holdAnswer(page, leaving.method, leaving.path);
  const left = answerTo(page, leaving.method, leaving.path, () => leave.dblclick());
  await expect(cancelButton(modalDialog(page))).toBeDisabled();
  expect(await closedByEscape(page)).toBe(false);
  await release();
  expect((await left).status()).toBe(204);
  await expectArrival(page, "/create-workspace");
  expect(watch.apiRequests.filter((request) => request === `POST ${leaving.path}`)).toEqual([`POST ${leaving.path}`]);
  await expectMembershipEnded(db, slug, gusEmail, gusEmail, 5, [{ identifier: "WEB", role: 5 }]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// The only admin's leaving is refused with the reason, its dialog open; his leaving's dialog, a removal's, a project's
// creation, the command palette and its shortcuts end as a Back takes him to another workspace.
test("W11 (page): an admin's dialogs end with the workspace they are of", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const { admin, adminEmail, gusEmail, slug } = await acmeWithGuest(api, testInfo);
  const betaSlug = slugFor(testInfo, "beta");
  await createWorkspace(api, admin.access_token, { name: "Beta", slug: betaSlug });
  // The admin's dialogs end with the workspace they were opened in, whose content is keyed by it (v0 design 7.7); he
  // has another, Beta, whose pages share acme's layout. From Beta's home his menu's acme entry, a link of the app's,
  // takes him to acme's, where he asks his leaving: a Back to Beta's home ends that dialog rather than ask it of Beta,
  // and a Forward to acme's does not bring it back. Then, from Beta's members page, the app takes him to acme's (the
  // acme entry, then its "Invite members"), where he asks gus's removal: a Back of two entries at once (the Back
  // button's list) to Beta's members page ends that dialog too.
  const page = await signedInPage(admin);
  const menu = workspaceMenuButton(page);
  /** Waits for the admin's page to show the workspace named: its address alone comes first (moveWithinApp says why). */
  const shows = (workspace: string) => expect(workspaceMenuOf(page, workspace)).toBeVisible();
  /** Opens the admin's menu, follows its item named to the path given, and waits for its workspace. */
  const throughMenu = async (name: string | RegExp, path: string, workspace: string) => {
    await menu.click();
    await page.getByRole("menuitem", { name, exact: true }).click();
    await expectArrival(page, path);
    await shows(workspace);
  };
  await page.goto(`/${betaSlug}`);
  await throughMenu(/Acme/, `/${slug}`, "Acme");
  await menu.click();
  await page.getByRole("menuitem", { name: "Leave workspace" }).click();
  await expect(modalDialog(page)).toHaveCount(1);
  await page.goBack();
  await expectArrival(page, `/${betaSlug}`);
  expect(await closedWithin(page)).toBe(true);
  await page.goForward();
  await expectArrival(page, `/${slug}`);
  await shows("Acme");
  expect(await shownWithin(modalDialog(page))).toBe(false);
  await throughMenu(/Beta/, `/${betaSlug}`, "Beta");
  await throughMenu("Invite members", `/${betaSlug}/settings/members`, "Beta");
  await throughMenu(/Acme/, `/${slug}`, "Acme");
  await throughMenu("Invite members", `/${slug}/settings/members`, "Acme");
  await askToEndMembership(page, gusEmail, "Remove");
  await expect(modalDialog(page)).toHaveCount(1);
  await page.evaluate(() => window.history.go(-2));
  await expectArrival(page, `/${betaSlug}/settings/members`);
  expect(await closedWithin(page)).toBe(true);
  // So does the projects page's creation, whose open flag the command palette's store holds, above the key: its host
  // closes it as acme's content goes. From Beta's projects page to acme's (the router's own move), Add Project, and a
  // Back to Beta's: the dialog does not open there, to create the project in Beta.
  /** The router's move to acme's projects page, done once it shows Secret, a project of acme's. */
  const toAcmesProjects = async () => {
    await moveToWorkspace(page, "Acme", `/${slug}/projects`);
    await expect(page.getByText("Secret", { exact: true }).first()).toBeVisible();
  };
  const addProject = page.getByRole("button", { name: "Add Project", exact: true });
  await moveWithinApp(page, `/${betaSlug}/projects`, addProject);
  await toAcmesProjects();
  await addProject.click();
  await expect(modalDialog(page)).toHaveCount(1);
  await page.goBack();
  await expectArrival(page, `/${betaSlug}/projects`);
  expect(await closedWithin(page)).toBe(true);
  // So do the command palette and its list of shortcuts, whose open flags the power-K store holds, each by its own
  // host: opened by its keys on acme's projects page, each ends with the Back to Beta's.
  /** From Beta's projects page to acme's, opens a dialog by keys, Backs to Beta's: whether the dialog ended. */
  const endsOnBack = async (keys: string) => {
    await toAcmesProjects();
    await expect(addProject).toBeVisible();
    await page.keyboard.press(keys);
    await expect(modalDialog(page)).toHaveCount(1);
    await page.goBack();
    await expectArrival(page, `/${betaSlug}/projects`);
    return closedWithin(page);
  };
  expect(await endsOnBack("ControlOrMeta+k"), "the palette").toBe(true);
  expect(await endsOnBack("ControlOrMeta+/"), "the shortcuts list").toBe(true);

  // The only admin's leaving, through the workspace menu: nerve refuses it, the reason read beside the dialog, which
  // stays until Cancel closes it and gives the focus back to the menu's button; he is acme's admin still.
  const leaving = { method: "POST", path: `/api/v0/workspaces/${slug}/leave` };
  await throughMenu(/Acme/, `/${slug}`, "Acme");
  await menu.click();
  await page.getByRole("menuitem", { name: "Leave workspace" }).click();
  await expect(modalDialog(page)).toHaveAccessibleName("Leave workspace?");
  const adminLeaving = await answerTo(page, leaving.method, leaving.path, () =>
    modalDialog(page).getByRole("button", { name: "Leave", exact: true }).click()
  );
  expect(adminLeaving.status()).toBe(409);
  const reason = page.getByText("The workspace would be left without an admin. Make another member an admin first.");
  await expect(reason).toBeVisible();
  expect(await announced(reason)).toBe(true);
  expect(await closedWithin(page)).toBe(false);
  await cancelButton(modalDialog(page)).click();
  await expect(modalDialog(page)).toHaveCount(0);
  await expect(menu).toBeFocused();
  await expectArrival(page, `/${slug}`);
  await expectMembership(db, slug, adminEmail, { role: 20, is_active: true });
});

/** The background of a workspace's entry, which holds the menu item that opens it, and the current one's own two. */
const entryBackground = (item: Locator) =>
  item.locator("..").evaluate((entry) => getComputedStyle(entry).backgroundColor);

test("W11 (page): the workspace menu by the keyboard marks each entry as the arrows reach it, up to a guest's leaving", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { gus, slug } = await acmeWithGuest(api, testInfo);
  await createWorkspace(api, gus.access_token, { name: "Beta", slug: slugFor(testInfo, "beta") });
  const page = await signedInPage(gus);
  const watch = await watchPage(page);
  await page.goto(`/${slug}`);
  await expect(workspaceMenuOf(page, "Acme")).toBeVisible();
  // The menu's button, its ring shown, opens the menu on its first item, acme's entry, the current workspace's, marked
  // a step darker than it rests; Beta's, listed after it, is marked as the arrows reach it, as by the pointer. From the
  // last item, signing out, one up is his leaving, past it creating a workspace: each action is marked as the arrows
  // reach it, the others not. The leaving's dialog hides the page behind it.
  const menu = workspaceMenuButton(page);
  await menu.focus();
  await expect(menu).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  const acme = page.getByRole("menuitem", { name: "Acme" });
  await expect(acme).toHaveAttribute("data-focus");
  const acmeMarked = await entryBackground(acme);
  const actions = ["Create workspace", "Leave workspace", "Sign out"].map((name) =>
    page.getByRole("menuitem", { name, exact: true })
  );
  const marked = () =>
    Promise.all(
      actions.map((action) => action.evaluate((item) => getComputedStyle(item).backgroundColor !== "rgba(0, 0, 0, 0)"))
    );
  const beta = page.getByRole("menuitem", { name: "Beta" });
  const betaMarked = async () => (await entryBackground(beta)) !== "rgba(0, 0, 0, 0)";
  expect(await betaMarked()).toBe(false);
  await page.keyboard.press("ArrowDown");
  await expect.poll(betaMarked).toBe(true);
  await page.keyboard.press("End");
  await expect.poll(marked).toEqual([false, false, true]);
  expect(await entryBackground(acme)).not.toBe(acmeMarked);
  await page.keyboard.press("ArrowUp");
  await expect.poll(marked).toEqual([false, true, false]);
  await page.keyboard.press("ArrowUp");
  await expect.poll(marked).toEqual([true, false, false]);
  await page.keyboard.press("ArrowDown");
  await expect.poll(marked).toEqual([false, true, false]);
  await page.keyboard.press("Enter");
  await expect(modalDialog(page)).toHaveAccessibleName("Leave workspace?");
  expect(await pageBehindHidden(page)).toBe(true);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

test("W11 (page): an admin's settings and invitations are items of the workspace menu, side by side in his workspace's entry", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { admin, slug } = await acmeWithGuest(api, testInfo);
  await createWorkspace(api, admin.access_token, { name: "Beta", slug: slugFor(testInfo, "beta") });
  const page = await signedInPage(admin);
  await page.goto(`/${slug}`);
  await expect(workspaceMenuOf(page, "Acme")).toBeVisible();
  const item = (name: string | RegExp) => page.getByRole("menuitem", { name, exact: true });
  const [acme, settings, inviting, beta] = [item(/Acme/), item("Settings"), item("Invite members"), item(/Beta/)];
  const openMenu = async () => {
    await workspaceMenuButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(acme).toHaveAttribute("data-focus");
  };

  // The arrows come to the two after the entry's own item, and then to the next workspace: each has a ring, and the
  // entry stays marked as it is by its own item. The pointer's mark is the entry's too, and no ring.
  await openMenu();
  const marked = await entryBackground(acme);
  const rings = () =>
    Promise.all([settings, inviting].map((link) => link.evaluate((shown) => getComputedStyle(shown).outlineStyle)));
  expect(await rings()).toEqual(["none", "none"]);
  await page.keyboard.press("ArrowDown");
  await expect.poll(rings).toEqual(["solid", "none"]);
  expect(await entryBackground(acme)).toBe(marked);
  await page.keyboard.press("ArrowDown");
  await expect.poll(rings).toEqual(["none", "solid"]);
  expect(await entryBackground(acme)).toBe(marked);
  await page.keyboard.press("ArrowDown");
  await expect(beta).toHaveAttribute("data-focus");
  expect(await rings()).toEqual(["none", "none"]);
  expect(await entryBackground(acme)).not.toBe(marked);
  for (const action of [settings, inviting]) {
    await action.hover();
    await expect(action).toHaveAttribute("data-focus");
    expect(await rings()).toEqual(["none", "none"]);
    expect(await entryBackground(acme)).toBe(marked);
  }

  // Enter opens each, and the menu closes.
  for (const [steps, path] of [
    [1, `/${slug}/settings`],
    [2, `/${slug}/settings/members`],
  ] as const) {
    if (steps === 2) await openMenu();
    else await page.keyboard.press("Home");
    for (let step = 0; step < steps; step++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expectArrival(page, path);
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
});
