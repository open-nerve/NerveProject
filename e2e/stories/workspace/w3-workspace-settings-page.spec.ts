import { expectArrival } from "../../fixtures/addresses";
import { changeRole, createWorkspace, slugFor } from "../../fixtures/api";
import { storedRows } from "../../fixtures/assert/stored";
import { expectWorkspaceDeleted, workspaceDetails } from "../../fixtures/assert/workspace";
import { accountId, anotherTabSignsIn, emailFor } from "../../fixtures/auth";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { closedByEscape } from "../../fixtures/dialogs";
import { furnishWorkspace } from "../../fixtures/furnish";
import { cancelButton, deleteButton } from "../../fixtures/locators/controls";
import { anotherBrowser, registerOnboarded } from "../../fixtures/people";
import { answerTo, holdAnswer, readsSettled, recordApi, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { confirmDeletion, deleteFromGeneralPage, pickTimeZone } from "../../fixtures/workspace-pages";

// W3, the workspace's settings (M3 design 2): the page versions, with the session switch of 7.1. The API version is
// in w3-workspace-settings.spec.ts.

test("W3, H18 (page): the admin changes the workspace's settings and deletes it", async ({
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
  const other = slugFor(testInfo, "other");
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  await createWorkspace(api, admin.access_token, { name: "Zeta", slug: other });
  const memberAccount = { email: memberEmail, token: member.access_token };
  await furnishWorkspace(api, db, admin.access_token, slug, memberAccount, emailFor(testInfo, "invitee"));
  const memberId = await accountId(api, member.access_token);

  const page = await signedInPage(admin);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/settings`);
  await expect(page.locator("#workspace-name")).toHaveValue("Acme");
  await test.step("Sent empty, the name's rule fails: the name takes the focus, its message its description", async () => {
    await page.locator("#workspace-name").fill("");
    await page.getByRole("button", { name: "Update workspace" }).click();
    await expect(page.locator("#workspace-name")).toBeFocused();
    await expect(page.locator("#workspace-name")).toHaveAccessibleDescription("This field is required");
    await page.locator("#workspace-name").fill("Acme, Inc.");
    await page.getByRole("button", { name: "Select organization size" }).click();
    await page.getByRole("option", { name: "11-50" }).click();
  });
  await test.step("The time zone by the keyboard alone (M3 design 7.7)", async () => {
    // The button then names the zone picked, and keeps the focus.
    await pickTimeZone(page, "UTC", "Asia/Shanghai");
    await expect(page.getByRole("button", { name: "Beijing" })).toBeFocused();
  });
  await test.step("The page sends the fields changed, the size as nerve's OrganizationSize names it", async () => {
    const updated = await sentTo(page, "PATCH", `/api/v0/workspaces/${slug}`, () =>
      page.getByRole("button", { name: "Update workspace" }).click()
    );
    expect([updated.answer.status(), updated.body]).toEqual([
      200,
      { name: "Acme, Inc.", organization_size: "11-50", timezone: "Asia/Shanghai" },
    ]);
    await expect(page.getByText("Workspace updated successfully")).toBeVisible();
    expect(await workspaceDetails(db, slug, adminEmail)).toEqual([
      { name: "Acme, Inc.", organization_size: "11-50", timezone: "Asia/Shanghai", written_by_them: true },
    ]);
    await page.reload();
    await expect(page.locator("#workspace-name")).toHaveValue("Acme, Inc.");
    await expect(page.getByRole("button", { name: "11-50" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Beijing" })).toBeVisible();
  });

  await test.step("The member sees what nerve holds, in a form he cannot change; he has no update and no deletion", async () => {
    const theMember = await anotherBrowser(browser, baseURL ?? "", member);
    const memberWatch = await watchPage(theMember.page);
    await theMember.page.goto(`/${slug}/settings`);
    await expect(theMember.page.locator("#workspace-name")).toHaveValue("Acme, Inc.");
    await expect(theMember.page.locator("#workspace-name")).toBeDisabled();
    await expect(theMember.page.getByRole("button", { name: "Update workspace" })).toHaveCount(0);
    await expect(deleteButton(theMember.page)).toHaveCount(0);
    expect([memberWatch.apiFailures, memberWatch.oldApiRequests, memberWatch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(theMember.page, memberWatch);
    await theMember.close();
  });

  await test.step("Made an admin, the member demotes the admin while his page is open", async () => {
    // Nerve refuses his next update, of the one field he changed, and the page says why and lets him try again. Made
    // an admin again, he goes on.
    const adminId = await accountId(api, admin.access_token);
    await changeRole(api, admin.access_token, slug, memberId, 20);
    await changeRole(api, member.access_token, slug, adminId, 15);
    const update = page.getByRole("button", { name: "Update workspace" });
    await expect(update).toBeDisabled();
    await page.locator("#workspace-name").fill("Acme Limited");
    const refused = await sentTo(page, "PATCH", `/api/v0/workspaces/${slug}`, () => update.click());
    expect([refused.answer.status(), refused.body]).toEqual([403, { name: "Acme Limited" }]);
    await expect(page.getByText("Your role does not allow this.")).toBeVisible();
    await expect(update).toBeEnabled();
    await changeRole(api, member.access_token, slug, adminId, 20);
  });

  await test.step("The admin deletes it; the root lands him on his other workspace, and the page says so", async () => {
    expect((await deleteFromGeneralPage(page, slug, "Acme, Inc.")).status()).toBe(204);
    await expectArrival(page, `/${other}`);
    await expect(page.getByText("Workspace deleted.")).toBeVisible();
    await expectWorkspaceDeleted(db, slug, adminEmail, ["workspace_member_invites"]);
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
      [`403 PATCH /api/v0/workspaces/${slug}`],
      [],
      [],
    ]);
  });
  await test.step("Two loads of the settings: the first, and the reload", async () => {
    // The deletion's landing navigates within the app. The browser's report of the refusal.
    await expectQuietConsole(page, watch, {
      errors: ["Failed to load resource: the server responded with a status of 403 (Forbidden)"],
    });
  });
});

// The session switch (M3 design 7.1, 9.6): a change the page sent before another tab moved it to another account may
// still succeed after, and the page is that account's then. The request reaches nerve before the switch, as X's: sent
// after it, it would be Y's, refused, and the page would stay put without any check of the session.
test("W3 (page): a deletion nerve made before another tab signed another account in, and answered after, neither moves the page nor says so: the page is that account's", async ({
  api,
  context,
  db,
  signedInPage,
}, testInfo) => {
  const x = emailFor(testInfo, "x");
  const y = emailFor(testInfo, "y");
  const xTokens = await registerOnboarded(api, x);
  const yTokens = await registerOnboarded(api, y);
  const slug = slugFor(testInfo);
  await createWorkspace(api, xTokens.access_token, { name: "Doomed", slug });
  await createWorkspace(api, xTokens.access_token, { name: "Kept", slug: slugFor(testInfo, "kept") });
  await createWorkspace(api, yTokens.access_token, { name: "Yours", slug: slugFor(testInfo, "yours") });
  const tabA = await signedInPage(xTokens);
  const watch = await watchPage(tabA);
  const recorded = recordApi(tabA);
  await tabA.goto(`/${slug}/settings`);
  await expect(tabA.locator("#workspace-name")).toHaveValue("Doomed");
  await readsSettled(recorded);

  // X deletes Doomed: nerve deletes it at once, and its answer waits (holdAnswer: route.fetch, later route.fulfill).
  const release = await holdAnswer(tabA, "DELETE", `/api/v0/workspaces/${slug}`);
  await confirmDeletion(tabA, "Doomed");
  // While it is out the dialog cannot be dismissed: Cancel is disabled, and Escape leaves it open.
  await expect(cancelButton(tabA.getByRole("dialog"))).toBeDisabled();
  expect(await closedByEscape(tabA)).toBe(false);
  const deletedAt = async () => (await storedRows(db, "workspaces", { slug }, "deleted_at"))[0]?.deleted_at ?? null;
  await expect.poll(deletedAt).toBeInstanceOf(Date);

  // Tab B keeps a sign-in of Y as the token manager does; tab A follows, and Doomed is not one of Y's.
  await anotherTabSignsIn(context, api, y);
  await expect(tabA.getByText("Workspace not found")).toBeVisible();

  // nerve's answer reaches tab A, waited for from its release on (answerTo), so that the wait's deadline is the
  // answer's alone. A move would come with the deletion's continuation, as its answer settles it: the window of 2 s
  // after the release is orders of magnitude longer than the moment that takes.
  const moved = tabA
    .waitForURL((url) => url.pathname !== `/${slug}/settings`, { timeout: 2_000 })
    .then(
      () => true,
      () => false
    );
  expect((await answerTo(tabA, "DELETE", `/api/v0/workspaces/${slug}`, release)).status()).toBe(204);
  expect(await moved).toBe(false);
  // counted at once, as a retrying check would pass once a toast had gone
  expect(await tabA.getByText("Workspace deleted.").count()).toBe(0);
  await expect(tabA.getByText("Workspace not found")).toBeVisible();
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  // One load of tab A.
  await expectQuietConsole(tabA, watch);
});
