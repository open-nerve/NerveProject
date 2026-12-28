import { expectArrival } from "../../fixtures/addresses";
import {
  accept,
  addProjectMembers,
  createProject,
  createWorkspace,
  invite,
  inviteAndAccept,
  listMembers,
  membershipOf,
  slugFor,
} from "../../fixtures/api";
import { expectMembership, expectMembershipEnded, expectWrittenLastBy } from "../../fixtures/assert/workspace";
import { accountId, bearer, emailFor, registeredPAT, shownNameOf } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import type { Database } from "../../fixtures/db";
import {
  announced,
  closedByEscape,
  closedWithin,
  focusInDialog,
  modalDialog,
  pageBehindHidden,
} from "../../fixtures/dialogs";
import { cancelButton } from "../../fixtures/locators/controls";
import { workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import { chooseByKeyboard } from "../../fixtures/menus";
import { anotherBrowser, registerOnboarded } from "../../fixtures/people";
import { answerTo, holdAnswer } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { askToEndMembership, endMembership, memberRow, pickRole } from "../../fixtures/workspace-pages";

// W7, the members' management (M3 design 2).

/**
 * The memberships of the account of email of the projects of the workspace of slug, ended ones too: each one's role,
 * whether it is active, and who wrote it last.
 */
const projectRoles = (db: Database, slug: string, email: string) =>
  db.query(
    `SELECT p.identifier, m.role, m.is_active, b.email AS by
       FROM project_members m JOIN projects p ON p.id = m.project_id JOIN workspaces w ON w.id = p.workspace_id
       JOIN users u ON u.id = m.member_id JOIN users b ON b.id = m.updated_by_id
      WHERE w.slug = $1 AND u.email = $2 AND m.deleted_at IS NULL ORDER BY p.identifier COLLATE "C"`,
    [slug, email]
  );

// The admin makes a member a guest in every project, removes another, ending her project memberships and no other
// invitation, and invites her back as a guest; nobody changes or removes his own membership, and the only admin cannot
// leave.
test("W7 (API): the admin changes and removes the workspace's members", async ({ api, db }, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = (await registeredPAT(api, adminEmail)).token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin, { name: "Acme", slug });
  // carol's address had an invitation to acme, which the admin deleted before she joined.
  const carolEmail = emailFor(testInfo, "carol");
  const [revoked] = await invite(api, admin, slug, [{ email: carolEmail, role: 15 }]);
  if (!revoked) {
    throw new Error("the invitation to carol was not created");
  }
  const revoking = await api.DELETE("/api/v0/workspace-invitations/{invitation_id}", {
    params: { path: { invitation_id: revoked.id } },
    headers: bearer(admin),
  });
  expect(revoking.response.status).toBe(204);
  const people = Object.fromEntries(
    await Promise.all(
      ["bob", "carol", "dave", "erin"].map(async (name) => {
        const email = emailFor(testInfo, name);
        const token = (await registeredPAT(api, email)).token;
        await inviteAndAccept(api, admin, slug, { email, token }, 15);
        return [name, { email, token, id: await accountId(api, token) }] as const;
      })
    )
  );
  const { bob, carol, dave, erin } = people as Record<
    "bob" | "carol" | "dave" | "erin",
    { email: string; token: string; id: string }
  >;
  // bob is the admin of a workspace of his own, Other, which invites carol; acme invites eve.
  const other = slugFor(testInfo, "other");
  await createWorkspace(api, bob.token, { name: "Other", slug: other });
  const [elsewhere] = await invite(api, bob.token, other, [{ email: carol.email, role: 15 }]);
  const [eves] = await invite(api, admin, slug, [{ email: emailFor(testInfo, "eve"), role: 5 }]);
  if (!elsewhere || !eves) {
    throw new Error("the invitations to carol in Other and to eve in acme were not created");
  }
  // bob and carol join Web; Ops is bob's own, carol its member; Docs is carol's own, dave its member, and erin was its
  // admin until she left acme.
  const join = async (projectId: string, token: string) =>
    (
      await api.POST("/api/v0/projects/{project_id}/join", {
        params: { path: { project_id: projectId } },
        headers: bearer(token),
      })
    ).response.status;
  const web = await createProject(api, admin, slug, { name: "Web", identifier: "WEB" });
  const ops = await createProject(api, bob.token, slug, { name: "Ops", identifier: "OPS" });
  const docs = await createProject(api, carol.token, slug, { name: "Docs", identifier: "DOCS" });
  expect(
    [
      await join(web.id, bob.token),
      await join(web.id, carol.token),
      await join(ops.id, carol.token),
      await join(docs.id, dave.token),
    ],
    "bob and carol join Web, carol Ops, dave Docs"
  ).toEqual([200, 200, 200, 200]);
  await addProjectMembers(api, carol.token, docs.id, [{ member_id: erin.id, role: 20 }]);
  await expectWrittenLastBy(db, slug, erin.email, { workspace: erin.email, DOCS: carol.email });
  const erinLeaves = await api.POST("/api/v0/workspaces/{slug}/leave", {
    params: { path: { slug } },
    headers: bearer(erin.token),
  });
  expect(erinLeaves.response.status, "erin leaves acme").toBe(204);
  const membership = (id: string) => membershipOf(api, admin, slug, id);
  const adminId = await accountId(api, admin);
  expect(
    await projectRoles(db, slug, erin.email),
    "erin's membership of Docs, an admin's, ended by her leaving"
  ).toEqual([{ identifier: "DOCS", role: 20, is_active: false, by: erin.email }]);

  // Nobody changes or removes his own membership; the only admin cannot leave, though Other has an admin.
  const own = await membership(adminId);
  const ownChange = await api.PATCH("/api/v0/workspace-members/{workspace_member_id}", {
    params: { path: { workspace_member_id: own } },
    body: { role: 15 },
    headers: bearer(admin),
  });
  const ownRemoval = await api.DELETE("/api/v0/workspace-members/{workspace_member_id}", {
    params: { path: { workspace_member_id: own } },
    headers: bearer(admin),
  });
  const leaving = await api.POST("/api/v0/workspaces/{slug}/leave", {
    params: { path: { slug } },
    headers: bearer(admin),
  });
  expect(
    [ownChange, ownRemoval, leaving].map((r) => [r.response.status, r.error?.code]),
    "the admin's own change, his own removal, his leaving"
  ).toEqual([
    [409, "workspace.own_membership"],
    [409, "workspace.own_membership"],
    [409, "workspace.sole_admin"],
  ]);
  await expectMembership(db, slug, adminEmail, { role: 20, is_active: true });

  // bob becomes a guest, and a guest in each of his projects: Ops is left without an admin. He wrote each of those
  // rows last, so that the admin's writing them shows.
  await expectWrittenLastBy(db, slug, bob.email, { workspace: bob.email, OPS: bob.email, WEB: bob.email });
  expect(await projectRoles(db, slug, bob.email), "bob's memberships of the projects, Ops's admin's").toEqual([
    { identifier: "OPS", role: 20, is_active: true, by: bob.email },
    { identifier: "WEB", role: 15, is_active: true, by: bob.email },
  ]);
  const demoted = await api.PATCH("/api/v0/workspace-members/{workspace_member_id}", {
    params: { path: { workspace_member_id: await membership(bob.id) } },
    body: { role: 5 },
    headers: bearer(admin),
  });
  expect(demoted.response.status).toBe(200);
  await expectMembership(db, slug, bob.email, { role: 5, is_active: true });
  await expectWrittenLastBy(db, slug, bob.email, { workspace: adminEmail, OPS: adminEmail, WEB: adminEmail });
  expect(await projectRoles(db, slug, bob.email), "bob's memberships of the projects").toEqual([
    { identifier: "OPS", role: 5, is_active: true, by: adminEmail },
    { identifier: "WEB", role: 5, is_active: true, by: adminEmail },
  ]);

  // carol, Docs's only active admin, dave its member, cannot be removed until the admin joins Docs; then her
  // memberships end, their rows kept, and no invitation but a pending one to her address in acme is touched: none is.
  const carolsMembership = await membership(carol.id);
  const remove = () =>
    api.DELETE("/api/v0/workspace-members/{workspace_member_id}", {
      params: { path: { workspace_member_id: carolsMembership } },
      headers: bearer(admin),
    });
  const refused = await remove();
  expect([refused.response.status, refused.error?.code]).toEqual([409, "project.sole_admin"]);
  await expectMembership(db, slug, carol.email, { role: 15, is_active: true });
  expect(await join(docs.id, admin), "the admin joins Docs").toBe(200);
  const invitations = () =>
    db.query("SELECT to_jsonb(i) AS row FROM workspace_member_invites i WHERE i.id = ANY ($1) ORDER BY i.id", [
      [revoked.id, elsewhere.id, eves.id],
    ]);
  const untouched = await invitations();
  expect(
    await db.query(
      `SELECT email FROM workspace_member_invites
        WHERE id = ANY ($1) AND responded_at IS NULL AND deleted_at IS NULL ORDER BY email`,
      [[elsewhere.id, eves.id]]
    ),
    "the invitations to carol in Other and to eve in acme, pending before the removal"
  ).toEqual([{ email: carol.email }, { email: emailFor(testInfo, "eve") }]);
  await expectWrittenLastBy(db, slug, carol.email, {
    workspace: carol.email,
    DOCS: carol.email,
    OPS: carol.email,
    WEB: carol.email,
  });
  expect((await remove()).response.status).toBe(204);
  await expectMembershipEnded(db, slug, carol.email, adminEmail, 15, [
    { identifier: "DOCS", role: 20 },
    { identifier: "OPS", role: 15 },
    { identifier: "WEB", role: 15 },
  ]);
  expect(await invitations(), "the deleted invitation to carol, hers to Other, eve's").toEqual(untouched);
  expect(
    (await listMembers(api, admin, slug)).map((m) => [m.member.id, m.is_active]),
    "acme's members, carol's membership ended"
  ).toContainEqual([carol.id, false]);
  const webMembers = await api.GET("/api/v0/projects/{project_id}/members", {
    params: { path: { project_id: web.id } },
    headers: bearer(admin),
  });
  expect(webMembers.data?.data.map((m) => m.member_id).toSorted()).toEqual([adminId, bob.id].toSorted());

  // Invited back as a guest, she accepts: her membership's row is active again as a guest's, and her ended project
  // memberships stay ended, a guest's: she sees none of the projects.
  const [invitation] = await invite(api, admin, slug, [{ email: carol.email, role: 5 }]);
  if (!invitation) {
    throw new Error("the invitation to carol was not created");
  }
  expect(await accept(api, carol.token, invitation)).toMatchObject({ slug, role: 5 });
  expect(await membership(carol.id), "carol's membership, restored").toBe(carolsMembership);
  await expectMembership(db, slug, carol.email, { role: 5, is_active: true });
  expect(await projectRoles(db, slug, carol.email), "carol's memberships of the projects").toEqual([
    { identifier: "DOCS", role: 5, is_active: false, by: carol.email },
    { identifier: "OPS", role: 5, is_active: false, by: carol.email },
    { identifier: "WEB", role: 5, is_active: false, by: carol.email },
  ]);
  const reads = await Promise.all(
    [web, ops, docs].map((project) =>
      api.GET("/api/v0/projects/{project_id}", {
        params: { path: { project_id: project.id } },
        headers: bearer(carol.token),
      })
    )
  );
  expect(
    reads.map((read) => [read.response.status, read.error?.code]),
    "carol reads Web, Ops and Docs"
  ).toEqual([
    [404, "project.not_found"],
    [404, "project.not_found"],
    [404, "project.not_found"],
  ]);
});

test("W7 (page): the admin changes and removes the workspace's members", async ({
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
  const join = async (name: string) => {
    const email = emailFor(testInfo, name);
    const tokens = await registerOnboarded(api, email);
    await inviteAndAccept(api, admin.access_token, slug, { email, token: tokens.access_token }, 15);
    return { email, tokens, id: await accountId(api, tokens.access_token) };
  };
  const bob = await join("bob");
  const carol = await join("carol");
  // bob is a member of Web, and the admin of Ops, his own.
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.access_token, web.id, [{ member_id: bob.id, role: 15 }]);
  await createProject(api, bob.tokens.access_token, slug, { name: "Ops", identifier: "OPS" });
  const membership = (id: string) => membershipOf(api, admin.access_token, slug, id);
  const members = `/${slug}/settings/members`;

  const { page, watch } = await test.step("carol, a member, sees each role as text", async () => {
    // Her own row's menu offers her leaving, and so does the workspace menu.
    const theMember = await anotherBrowser(browser, baseURL ?? "", carol.tokens);
    const memberWatch = await watchPage(theMember.page);
    await theMember.page.goto(members);
    await expect(memberRow(theMember.page, bob.email)).toContainText("Member");
    await expect(memberRow(theMember.page, bob.email).locator("button")).toHaveCount(0);
    await expect(memberRow(theMember.page, adminEmail).locator("button")).toHaveCount(0);
    await memberRow(theMember.page, carol.email).locator("button").first().click();
    await expect(theMember.page.getByRole("menuitem", { name: "Leave", exact: true })).toBeVisible();
    await theMember.page.keyboard.press("Escape");
    await expect(theMember.page.getByRole("menu")).toHaveCount(0);
    await workspaceMenuButton(theMember.page).click();
    await expect(theMember.page.getByRole("menuitem", { name: "Leave workspace" })).toBeVisible();
    expect([memberWatch.apiFailures, memberWatch.oldApiRequests, memberWatch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(theMember.page, memberWatch);
    await theMember.close();
    const page = await signedInPage(admin);
    const watch = await watchPage(page);
    await page.goto(members);
    return { page, watch };
  });
  await test.step("The search, focused as the page opens, is marked", async () => {
    const search = page.getByPlaceholder("Search...", { exact: true });
    await expect(search).toBeFocused();
    await expect(search.locator("..")).not.toHaveCSS("box-shadow", "none");
  });
  await test.step("His own row: his role as text, nothing to pick", async () => {
    await expect(memberRow(page, adminEmail)).toContainText("Admin");
    await expect(memberRow(page, adminEmail).getByRole("button", { name: "Admin", exact: true })).toHaveCount(0);
  });

  const bobsMenu = memberRow(page, bob.email).getByRole("button", { name: `${shownNameOf(bob.email)} options` });
  await test.step("bob's row menu, named by him, shows, and is marked, as Tab reaches it from his avatar", async () => {
    await memberRow(page, bob.email).getByRole("link").first().focus();
    await page.keyboard.press("Tab");
    await expect(bobsMenu).toBeFocused();
    await expect(bobsMenu).toHaveCSS("opacity", "1");
    await expect(bobsMenu).not.toHaveCSS("outline-style", "none");
  });
  await test.step("By the keyboard alone", async () => {
    // Enter opens it, the arrow keys and Enter choose Remove, and the dialog that asks, cancelled, gives the focus
    // back to the menu; opened again, Escape closes it.
    await chooseByKeyboard(page, bobsMenu, "Remove");
    await expect(modalDialog(page)).toHaveAccessibleName(`Remove ${shownNameOf(bob.email)}?`);
    const cancel = cancelButton(modalDialog(page));
    await expect(cancel).toBeVisible();
    await cancel.press("Enter");
    await expect(bobsMenu).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Remove", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(bobsMenu).toBeFocused();
  });
  await test.step("The table's sort menus, each named by its column, are Tab stops, marked as Tab reaches them", async () => {
    // And worked by the keyboard: from Full name, Tab reaches Display name, then Email, whose Z to A puts carol
    // first and the admin last.
    await page.getByRole("button", { name: "Full name", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Display name", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    const byEmail = page.getByRole("button", { name: "Email", exact: true });
    await expect(byEmail).toBeFocused();
    await expect(byEmail).not.toHaveCSS("outline-style", "none");
    await chooseByKeyboard(page, byEmail, "Z A");
    await expect(page.locator("tbody tr").first()).toContainText(carol.email);
    await expect(page.locator("tbody tr").last()).toContainText(adminEmail);
  });

  await test.step("bob becomes a guest", async () => {
    // The page sends the role's number (nerve refuses a string), and so is he in each project.
    const demoted = await pickRole(page, bob.email, await membership(bob.id), { from: "Member", to: "Guest" });
    expect([demoted.answer.status(), demoted.body]).toEqual([200, { role: 5 }]);
    await expect(memberRow(page, bob.email).getByRole("button", { name: "Guest", exact: true })).toBeVisible();
    await expectMembership(db, slug, bob.email, { role: 5, is_active: true });
    expect(await projectRoles(db, slug, bob.email)).toEqual([
      { identifier: "OPS", role: 5, is_active: true, by: adminEmail },
      { identifier: "WEB", role: 5, is_active: true, by: adminEmail },
    ]);
  });

  const removal =
    await test.step("carol is removed: her membership ends, its row kept; a new invitation brings her back, with its role", async () => {
      const carols = await membership(carol.id);

      return { method: "DELETE", path: `/api/v0/workspace-members/${carols}` };
    });
  await test.step("While the removal is out the dialog that asked cannot be dismissed", async () => {
    // Cancel is disabled, and Escape leaves it open. The page mounts the dialog only while it is open: the page
    // behind it is hidden all the same.
    const release = await holdAnswer(page, removal.method, removal.path);
    const removed = endMembership(page, carol.email, "Remove", removal);
    await expect(cancelButton(page.getByRole("dialog"))).toBeDisabled();
    expect(await pageBehindHidden(page)).toBe(true);
    expect(await closedByEscape(page)).toBe(false);
    await release();
    expect((await removed).status()).toBe(204);
    await expect(memberRow(page, carol.email)).toContainText("Suspended");
    await expectMembershipEnded(db, slug, carol.email, adminEmail, 15, []);
    await inviteAndAccept(api, admin.access_token, slug, { email: carol.email, token: carol.tokens.access_token }, 5);
    await expectMembership(db, slug, carol.email, { role: 5, is_active: true });
  });

  await test.step("His leaving, as the only admin, by the keyboard", async () => {
    // While it is out its button is disabled under the focus, which stays in the dialog, an Escape meanwhile too
    // (ModalCore stops it before Headless UI's Dialog, which would blur the dialog itself); nerve refuses it, the
    // focus goes back to the button, and the page says why, read beside the dialog, which stays until Cancel
    // closes it.
    const leaving = { method: "POST", path: `/api/v0/workspaces/${slug}/leave` };
    await askToEndMembership(page, adminEmail, "Leave");
    await expect(modalDialog(page)).toHaveAccessibleName("Leave workspace?");
    const leave = modalDialog(page).getByRole("button", { name: "Leave", exact: true });
    const releaseLeaving = await holdAnswer(page, leaving.method, leaving.path);
    const refused = answerTo(page, leaving.method, leaving.path, () => leave.press("Enter"));
    await expect(modalDialog(page).getByRole("button", { name: "Leaving", exact: true })).toBeDisabled();
    expect(await focusInDialog(page)).toBe(true);
    expect(await closedByEscape(page)).toBe(false);
    expect(await focusInDialog(page)).toBe(true);
    await releaseLeaving();
    expect((await refused).status()).toBe(409);
    await expect(leave).toBeFocused();
    const reason = page.getByText("The workspace would be left without an admin. Make another member an admin first.");
    await expect(reason).toBeVisible();
    expect(await announced(reason)).toBe(true);
    expect(await closedWithin(page)).toBe(false);
    await cancelButton(modalDialog(page)).click();
    await expect(modalDialog(page)).toHaveCount(0);
    await expectArrival(page, members);
    await expectMembership(db, slug, adminEmail, { role: 20, is_active: true });
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
      [`409 ${leaving.method} ${leaving.path}`],
      [],
      [],
    ]);
    await expectQuietConsole(page, watch, {
      errors: ["Failed to load resource: the server responded with a status of 409 (Conflict)"],
    });
  });
});
