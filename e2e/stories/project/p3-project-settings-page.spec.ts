import { expectArrival, moveWithinApp } from "../../fixtures/addresses";
import {
  addProjectMembers,
  createProject,
  createWorkspace,
  inviteAndAccept,
  projectMembershipOf,
  projectMemberWrites,
  slugFor,
} from "../../fixtures/api";
import { projectSettingsOf } from "../../fixtures/assert/project";
import { accountId, emailFor, shownNameOf } from "../../fixtures/auth";
import { expectQuietConsole, requestsElsewhere, watchPage } from "../../fixtures/browser";
import { announced, closedByEscape, closedWithin, enabledWithin, modalDialog } from "../../fixtures/dialogs";
import { cancelButton, deleteButton } from "../../fixtures/locators/controls";
import { anotherBrowser, newAccount, registerOnboarded } from "../../fixtures/people";
import { answerTo, bodiesSentTo, sentHeld, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// P3's page version (M3 design 2, 3.4, 3.5, 3.19, 7.6): a project's settings on its pages, as its admin changes
// them: the general page, the features and the auto-archiving, the members' defaults; and another project's settings
// reached without leaving the route. The API version is p3-project-settings.spec.ts.

// The project's admin changes its name, identifier, description, visibility, time zone and icon on its general page,
// which hold after a reload; an identifier another project has is said under it and nothing is sent; the page waits
// for nerve; its member sees them and can change nothing.
test("P3 (page): the project's admin changes its general settings", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = await registerOnboarded(api, adminEmail);
  const memberEmail = emailFor(testInfo, "member");
  const member = await registerOnboarded(api, memberEmail);
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  await inviteAndAccept(api, admin.access_token, slug, { email: memberEmail, token: member.access_token }, 15);
  await createProject(api, admin.access_token, slug, { name: "Ops", identifier: "OPS" });
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  const memberId = await accountId(api, member.access_token);
  await addProjectMembers(api, admin.access_token, web.id, [{ member_id: memberId, role: 15 }]);

  const page = await signedInPage(admin);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/settings/projects/${web.id}`);
  await expect(page.locator("#project-name")).toHaveValue("Web");
  await page.locator("#project-name").fill("Site");
  await page.locator("#project-description").fill("The site");
  await page.getByRole("button", { name: "Public" }).click();
  await page.getByRole("option", { name: /Private/ }).click();
  // the workspace's time zone, which the project took, for Shanghai's
  await page.getByRole("button", { name: "UTC" }).click();
  await page.getByRole("combobox", { name: "Search" }).fill("Asia/Shanghai");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  // The icon: the project has none, so the picker opens on its icons; an emoji from the emoji nerve serves.
  await page.getByRole("button", { name: "Project icon" }).click();
  await page.getByRole("tab", { name: "Emoji" }).click();
  await page.getByRole("searchbox").fill("rocket");
  await page.getByRole("gridcell", { name: "Rocket" }).click();
  await expect(page.getByRole("button", { name: "Project icon" })).toContainText("🚀");

  // An identifier another project has: the page asks nerve, says so under it, and sends no change.
  const changes = await bodiesSentTo(page, "PATCH", `/api/v0/projects/${web.id}`);
  const update = page.getByRole("button", { name: "Update project" });
  await page.locator("#project-identifier").fill("o.ps");
  await expect(page.locator("#project-identifier")).toHaveValue("OPS");
  const checked = await answerTo(page, "GET", `/api/v0/workspaces/${slug}/project-identifiers/OPS`, () =>
    update.click()
  );
  expect(await checked.json()).toEqual({ available: false });
  const taken = "A project of this workspace already has this identifier.";
  await expect(page.getByText(taken)).toBeVisible();
  // the field refused takes the focus, its message its description
  await expect(page.locator("#project-identifier")).toBeFocused();
  await expect(page.locator("#project-identifier")).toHaveAccessibleDescription(taken);
  await expect(update).toBeEnabled();
  expect(changes).toEqual([]);

  // Changed: every field the page edits here, the button busy until nerve answers, then with nothing to send.
  await page.locator("#project-identifier").fill("site");
  const { body, release } = await sentHeld(page, "PATCH", `/api/v0/projects/${web.id}`, () => update.click());
  const logo = { in_use: "emoji", emoji: { value: "128640" } };
  const settings = {
    name: "Site",
    identifier: "SITE",
    description: "The site",
    network: 0,
    logo_props: logo,
    timezone: "Asia/Shanghai",
  };
  expect(body).toEqual(settings);
  expect(await enabledWithin(page.getByRole("button", { name: "Updating" }))).toBe(false);
  expect((await release()).status()).toBe(200);
  await expect(page.getByText("Project updated successfully")).toBeVisible();
  await expect(update).toBeDisabled();
  expect(await projectSettingsOf(db, web.id)).toMatchObject({ ...settings, by: adminEmail });
  await page.reload();
  await expect(page.locator("#project-name")).toHaveValue("Site");
  await expect(page.locator("#project-identifier")).toHaveValue("SITE");
  await expect(page.locator("#project-description")).toHaveValue("The site");
  await expect(page.getByRole("button", { name: "Private" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Beijing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Project icon" })).toContainText("🚀");

  // Its member sees what nerve holds, in a form he cannot change, and no archiving or deletion.
  const theMember = await anotherBrowser(browser, baseURL ?? "", member);
  const memberWatch = await watchPage(theMember.page);
  await theMember.page.goto(`/${slug}/settings/projects/${web.id}`);
  await expect(theMember.page.locator("#project-name")).toHaveValue("Site");
  await Promise.all(
    ["#project-name", "#project-identifier", "#project-description"].map((field) =>
      expect(theMember.page.locator(field), field).toBeDisabled()
    )
  );
  await Promise.all(
    ["Project icon", "Private", "Beijing", "Update project"].map((name) =>
      expect(theMember.page.getByRole("button", { name }), name).toBeDisabled()
    )
  );
  await expect(theMember.page.getByRole("button", { name: "Archive" })).toHaveCount(0);
  await expect(deleteButton(theMember.page)).toHaveCount(0);
  expect([memberWatch.apiFailures, memberWatch.oldApiRequests, memberWatch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(theMember.page, memberWatch);
  await theMember.close();

  // The emoji came from nerve: nothing asked of another address, nothing blocked.
  expect(requestsElsewhere(page, watch)).toEqual([]);
  expect([watch.cspViolations, watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], [], []]);
  // the first load, and the reload
  await expectQuietConsole(page, watch);
});

test("P3 (page): the project's admin turns its features on and has its closed work items archived", async ({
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
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  const settings = `/${slug}/settings/projects/${web.id}`;
  const projectApi = `/api/v0/projects/${web.id}`;

  const page = await signedInPage(admin);
  const watch = await watchPage(page);
  /** Opens the page of the feature of path and turns it on: the feature alone is sent, the switch then shows it. */
  const flip = async (path: string, name: string) => {
    await page.goto(`${settings}/features/${path}`);
    const toggle = page.getByRole("switch", { name });
    await expect(toggle).not.toBeChecked();
    const flipped = await sentTo(page, "PATCH", projectApi, () => toggle.click());
    await expect(toggle).toBeChecked();
    return [flipped.answer.status(), flipped.body];
  };
  expect(await flip("cycles", "Enable cycles")).toEqual([200, { cycle_view: true }]);
  expect(await flip("modules", "Enable modules")).toEqual([200, { module_view: true }]);
  expect(await flip("views", "Enable views")).toEqual([200, { issue_views_view: true }]);
  expect(await flip("intake", "Enable intake")).toEqual([200, { intake_view: true }]);

  await test.step("The auto-archiving: on, after a month", async () => {
    await page.goto(`${settings}/automations`);
    const turnedOn = await sentTo(page, "PATCH", projectApi, () =>
      page.getByRole("switch", { name: "Auto-archive closed work items" }).click()
    );
    expect([turnedOn.answer.status(), turnedOn.body]).toEqual([200, { archive_in: 1 }]);
  });
  await test.step("A range of his own: the modal waits for nerve, busy and not to be closed", async () => {
    // It closes once nerve has made it.
    await page.getByRole("button", { name: "1 month" }).click();
    await page.getByRole("option", { name: "Customize time range" }).click();
    await expect(modalDialog(page)).toHaveAccessibleName("Customize time range");
    // 0, confirmed by Enter: the months' rule refuses it, the field read invalid, its message its description; and 13, the
    // same. That rule is the field's only one (a number input's own range would stop the form before it, the field read
    // invalid with no message): a text input that a phone gives its numeric keypad (its input mode), taking digits only:
    // 1.5 is 15.
    await expect(page.locator("#archive_in")).toHaveAttribute("inputmode", "numeric");
    await page.locator("#archive_in").fill("0");
    await page.locator("#archive_in").press("Enter");
    await expect(page.locator("#archive_in")).toHaveAccessibleDescription("Select a month between 1 and 12.");
    await expect(page.locator("#archive_in")).toHaveAttribute("aria-invalid", "true");
    await page.locator("#archive_in").fill("13");
    await page.locator("#archive_in").press("Enter");
    await expect(page.locator("#archive_in")).toHaveAccessibleDescription("Select a month between 1 and 12.");
    await expect(page.locator("#archive_in")).toHaveAttribute("aria-invalid", "true");
    await page.locator("#archive_in").fill("1.5");
    await expect(page.locator("#archive_in")).toHaveValue("15");
  });
  await test.step("Sent empty, the months' rule fails: the field takes the focus, its message its description", async () => {
    await page.locator("#archive_in").fill("");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(page.locator("#archive_in")).toBeFocused();
    await expect(page.locator("#archive_in")).toHaveAccessibleDescription("Select a month between 1 and 12.");
    await page.locator("#archive_in").fill("6");
    const { body, release } = await sentHeld(page, "PATCH", projectApi, () =>
      page.getByRole("button", { name: "Update", exact: true }).click()
    );
    expect(body).toEqual({ archive_in: 6 });
    await expect(page.getByRole("button", { name: "Updating" })).toBeDisabled();
    await expect(cancelButton(page)).toBeDisabled();
    expect(await closedByEscape(page)).toBe(false);
    expect((await release()).status()).toBe(200);
    await expect(page.locator("#archive_in")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "6 months" })).toBeVisible();
  });
  const months = page.getByRole("button", { name: "3 months" });
  await test.step("Then 3 months, from the list", async () => {
    await page.getByRole("button", { name: "6 months" }).click();
    const three = await sentTo(page, "PATCH", projectApi, () => page.getByRole("option", { name: "3 months" }).click());
    expect([three.answer.status(), three.body]).toEqual([200, { archive_in: 3 }]);
    await expect(months).toBeVisible();
    await expect(page.getByRole("listbox")).toHaveCount(0);
  });
  await test.step("The custom range by the keyboard: an option of the list, which Enter on the select opens with 3 months active", async () => {
    // The arrows reach it after the months, and Enter opens its dialog. Escape closes the dialog, the focus back
    // on the select.
    await months.focus();
    await page.keyboard.press("Enter");
    const list = page.getByRole("listbox");
    const customRange = list.getByRole("option", { name: "Customize time range" });
    await expect(customRange).toBeVisible();
    // 3 months, then 6, 9, 12 and the custom range
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(list).toHaveAttribute("aria-activedescendant", (await customRange.getAttribute("id")) ?? "");
    await page.keyboard.press("Enter");
    await expect(modalDialog(page)).toHaveAccessibleName("Customize time range");
    await page.keyboard.press("Escape");
    await expect(modalDialog(page)).toHaveCount(0);
    await expect(months).toBeFocused();
  });
  await test.step("A range nerve refuses", async () => {
    // Ann, an admin of Web and a member of Acme, opens her custom range, and he makes her a member of Web
    // meanwhile. Her modal stays, says why, and is no longer busy, to try again or to cancel; nothing changes.
    const annEmail = emailFor(testInfo, "ann");
    const ann = await registerOnboarded(api, annEmail);
    await inviteAndAccept(api, admin.access_token, slug, { email: annEmail, token: ann.access_token }, 15);
    const annId = await accountId(api, ann.access_token);
    await addProjectMembers(api, admin.access_token, web.id, [{ member_id: annId, role: 20 }]);
    const theOtherAdmin = await anotherBrowser(browser, baseURL ?? "", ann);
    const annWatch = await watchPage(theOtherAdmin.page);
    await theOtherAdmin.page.goto(`${settings}/automations`);
    await theOtherAdmin.page.getByRole("button", { name: "3 months" }).click();
    await theOtherAdmin.page.getByRole("option", { name: "Customize time range" }).click();
    await theOtherAdmin.page.locator("#archive_in").fill("9");
    const anns = await projectMembershipOf(api, admin.access_token, web.id, annId);
    expect((await projectMemberWrites(api, web.id).change(admin.access_token, anns, 15)).status).toBe(200);
    const updateRange = modalDialog(theOtherAdmin.page).getByRole("button", { name: "Update", exact: true });
    const refused = await sentTo(theOtherAdmin.page, "PATCH", projectApi, () => updateRange.click());
    expect([refused.answer.status(), refused.body]).toEqual([403, { archive_in: 9 }]);
    const reason = theOtherAdmin.page
      .getByRole("region", { name: "Notifications" })
      .getByText("Your role does not allow this.", { exact: true });
    await expect(reason).toBeVisible();
    expect(await announced(reason)).toBe(true);
    expect(await closedWithin(theOtherAdmin.page)).toBe(false);
    await expect(updateRange).toBeEnabled();
    const cancelRange = cancelButton(modalDialog(theOtherAdmin.page));
    await expect(cancelRange).toBeEnabled();
    await cancelRange.click();
    expect(await closedWithin(theOtherAdmin.page)).toBe(true);
    expect([annWatch.apiFailures, annWatch.oldApiRequests, annWatch.pageErrors]).toEqual([
      [`403 PATCH ${projectApi}`],
      [],
      [],
    ]);
    // a load of the automations page; the browser's report of the refusal
    await expectQuietConsole(theOtherAdmin.page, annWatch, {
      errors: ["Failed to load resource: the server responded with a status of 403 (Forbidden)"],
    });
    await theOtherAdmin.close();
    expect(await projectSettingsOf(db, web.id)).toMatchObject({
      cycle_view: true,
      module_view: true,
      issue_views_view: true,
      intake_view: true,
      archive_in: 3,
      by: adminEmail,
    });
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    // a load of each feature's page, and of the automations page
    await expectQuietConsole(page, watch);
  });
});

test("P3 (page): the project's admin makes a member its lead and its default assignee, each picked from its members who are not its guests, and lets its guests see every work item", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const adminEmail = emailFor(testInfo, "admin");
  const admin = await registerOnboarded(api, adminEmail);
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  // ann is Web's member, gus its guest; otto is a member of acme, not of Web.
  const [ann, gus, otto] = await Promise.all(["ann", "gus", "otto"].map((label) => newAccount(api, testInfo, label)));
  if (!ann || !gus || !otto) throw new Error("the accounts were not registered");
  await inviteAndAccept(api, admin.access_token, slug, ann, 15);
  await inviteAndAccept(api, admin.access_token, slug, gus, 5);
  await inviteAndAccept(api, admin.access_token, slug, otto, 15);
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.access_token, web.id, [
    { member_id: ann.id, role: 15 },
    { member_id: gus.id, role: 5 },
  ]);

  const page = await signedInPage(admin);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/settings/projects/${web.id}/members`);
  /** Picks ann in the member select under title: the select offers the admin and ann, and none; the page sends field. */
  const pickAnn = async (title: string) => {
    await page.getByRole("heading", { name: title }).locator("xpath=following::button[1]").click();
    await expect(page.getByRole("option")).toHaveCount(3);
    await expect(page.getByRole("option", { name: shownNameOf(adminEmail) })).toBeVisible();
    await expect(page.getByRole("option", { name: "None" })).toBeVisible();
    const picked = await sentTo(page, "PATCH", `/api/v0/projects/${web.id}`, () =>
      page.getByRole("option", { name: shownNameOf(ann.email) }).click()
    );
    await expect(page.getByRole("heading", { name: title }).locator("xpath=following::button[1]")).toHaveText(
      new RegExp(shownNameOf(ann.email))
    );
    return [picked.answer.status(), picked.body];
  };
  expect(await pickAnn("Project Lead")).toEqual([200, { project_lead_id: ann.id }]);
  expect(await pickAnn("Default Assignee")).toEqual([200, { default_assignee_id: ann.id }]);
  const guests = await sentTo(page, "PATCH", `/api/v0/projects/${web.id}`, () =>
    page.getByRole("switch", { name: "Guest access" }).click()
  );
  expect([guests.answer.status(), guests.body]).toEqual([200, { guest_view_all_features: true }]);
  await expect(page.getByRole("switch", { name: "Guest access" })).toBeChecked();

  expect(await projectSettingsOf(db, web.id)).toMatchObject({
    lead: ann.email,
    default_assignee: ann.email,
    guest_view_all_features: true,
    by: adminEmail,
  });
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

test("P3 (page): another project's general page, reached without leaving the route, shows that project's values; a dialog opened on one ends as a Back takes the route to the other", async ({
  api,
  signedInPage,
}, testInfo) => {
  const admin = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  const ops = await createProject(api, admin.access_token, slug, { name: "Ops", identifier: "OPS" });
  const web = await createProject(api, admin.access_token, slug, { name: "Web", identifier: "WEB" });
  const page = await signedInPage(admin);
  const watch = await watchPage(page);
  // the router's own move, as a switcher on the settings pages would make it: no link of the app does it yet
  await page.goto(`/${slug}/settings/projects/${web.id}`);
  await expect(page.locator("#project-name")).toHaveValue("Web");
  await moveWithinApp(page, `/${slug}/settings/projects/${ops.id}`, () =>
    expect(page.locator("#project-name")).toHaveValue("Ops")
  );
  // Web's read is in the session's cache: the wrapper, mounted afresh for Web (the layout's content is keyed by the
  // project), shows its page at once
  await moveWithinApp(page, `/${slug}/settings/projects/${web.id}`, () =>
    expect(page.locator("#project-identifier")).toHaveValue("WEB")
  );
  // Web's archiving, asked, ends as a Back takes the route to Ops's general page, under the same layout: the dialog
  // does not stay to archive Ops (v0 design 7.7).
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(1);
  await page.goBack();
  await expectArrival(page, `/${slug}/settings/projects/${ops.id}`);
  expect(await closedWithin(page)).toBe(true);
  await expect(page.locator("#project-name")).toHaveValue("Ops");

  expect([watch.cspViolations, watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], [], []]);
  await expectQuietConsole(page, watch);
});
