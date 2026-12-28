/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Page } from "@playwright/test";

import { answer, createWorkspace, slugFor } from "../../fixtures/api";
import { bearer, emailFor, password } from "../../fixtures/auth";
import { addressIs, signInPath, submitSignIn } from "../../fixtures/auth-pages";
import { expectQuietConsole, requestsElsewhere, watchPage, type PageWatch } from "../../fixtures/browser";
import type { Database } from "../../fixtures/db";
import { recordApi } from "../../fixtures/cycle-pages";
import { modalDialog, sentWithin } from "../../fixtures/dialogs";
import { workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import { moveWithinApp, registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { invitationFormRow } from "../../fixtures/workspace-pages";
import { readsSettled } from "../../fixtures/workspace-view-pages";

// K18, correctness and safety (M8 design 2 K18; M8 P5 spec §2.14 item 1): accounts. One rule of e-mail addresses for
// the pages and nerve (§2.6, M3-08): an address is printable ASCII, an internationalised domain comes in its xn-- form
// alone, so nerve refuses bücher.de, 422 invalid_format on the address's field, and the sign-up page and the invitation
// form refuse it alike, sending nothing; the invitation form takes what nerve takes, an apostrophe too, which its own
// pattern refused before. And after a sign-in, a next_path into a workspace the new account cannot enter is not followed
// (§2.13, M3-09, the owner's (c) of 2026-12-10): a sign-out keeps the page it left as next_path, on the "Workspace not
// found" page too, and whoever signs in next lands as without one when he is no member of its workspace. Each property
// is a soft assertion (K11's precedent), so that a run names every sentence that fails.

/** The local part of an address of this run (emailFor's): the users of a worker's database are its tests'. */
const localOf = (email: string) => email.slice(0, email.indexOf("@"));

/** The accounts nerve keeps whose address is email, in any case (none of its users is deleted here). */
const accountsOf = (db: Database, email: string) =>
  db.query<{ email: string }>("SELECT email FROM users WHERE lower(email) = lower($1)", [email]);

/** The invitations to the workspace of slug that nerve keeps, undeleted, each by its address. */
const invitationsTo = (db: Database, slug: string) =>
  db.query<{ email: string }>(
    `SELECT i.email FROM workspace_member_invites i JOIN workspaces w ON w.id = i.workspace_id
      WHERE w.slug = $1 AND i.deleted_at IS NULL ORDER BY i.email`,
    [slug]
  );

/**
 * The status of nerve's answer to the request of method to path that act makes page send, or "none" when page sends
 * none within 10 seconds: a form that refuses its value sends nothing.
 */
async function statusOf(page: Page, method: string, path: string, act: () => Promise<void>) {
  const answered = page
    .waitForResponse((res) => res.request().method() === method && new URL(res.url()).pathname === path, {
      timeout: 10_000,
    })
    .catch(() => undefined);
  await act();
  return (await answered)?.status() ?? "none";
}

/**
 * How a page story ends (M8 P4 spec §2.9): the API failures it makes alone, and the browser's reports of them (errors);
 * no old API request, uncaught error, request to another origin or CSP violation; nothing else in the console.
 */
async function expectEnded(page: Page, watch: PageWatch, failures: string[] = [], errors: string[] = []) {
  expect.soft(watch.apiFailures, "the failed API requests").toEqual(failures);
  expect.soft([watch.oldApiRequests, watch.pageErrors], "old API requests, uncaught errors").toEqual([[], []]);
  expect.soft(requestsElsewhere(page, watch), "the page's requests to another origin").toEqual([]);
  expect.soft(watch.cspViolations, "the CSP violations").toEqual([]);
  await expectQuietConsole(page, watch, { errors });
}

/** nerve's refusal of a value of field as no address (rule P). */
const invalidFormat = (field: string) => ({
  status: 422,
  code: "validation_failed",
  errors: [{ field, code: "invalid_format" }],
});

// An address at bücher.de is refused, at the sign-up and in an invitation, 422 invalid_format on its field, and nerve
// keeps neither; the same domain in its xn-- form signs up, one account; o'brien@example.com, an apostrophe in it, is
// invited.
test("K18 (API): an address of a domain beyond ASCII is refused at the sign-up and in an invitation", async ({
  api,
  db,
}, testInfo) => {
  const local = localOf(emailFor(testInfo, "ab"));
  const [unicode, ascii] = [`${local}@bücher.de`, `${local}@xn--bcher-kva.de`];
  const signedUp = (email: string) => api.POST("/api/v0/auth/register", { body: { email, password } });

  const refused = await signedUp(unicode);
  expect.soft(answer(refused.response, refused.error), "bücher.de, signed up").toEqual(invalidFormat("email"));
  expect.soft(await accountsOf(db, unicode), "bücher.de: no account").toEqual([]);
  const taken = await signedUp(ascii);
  expect.soft(taken.response.status, "xn--bcher-kva.de, signed up").toBe(201);
  expect.soft(await accountsOf(db, ascii), "xn--bcher-kva.de: one account").toEqual([{ email: ascii }]);

  const admin = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  const invited = (email: string) =>
    api.POST("/api/v0/workspaces/{slug}/invitations", {
      params: { path: { slug } },
      body: { invitations: [{ email, role: 15 }] },
      headers: bearer(admin.access_token),
    });
  const unicodeInvited = await invited("cd@bücher.de");
  expect
    .soft(answer(unicodeInvited.response, unicodeInvited.error), "cd@bücher.de, invited")
    .toEqual(invalidFormat("invitations[0].email"));
  expect.soft(await invitationsTo(db, slug), "cd@bücher.de: no invitation").toEqual([]);
  const apostrophe = await invited("o'brien@example.com");
  expect.soft(apostrophe.response.status, "o'brien@example.com, invited").toBe(201);
  expect
    .soft(await invitationsTo(db, slug), "o'brien@example.com: its invitation")
    .toEqual([{ email: "o'brien@example.com" }]);
});

// The sign-up page says Email is invalid of an address at bücher.de and sends nothing; the invitation form says the
// same of cd@bücher.de under its address and sends nothing, and sends o'brien@example.com, which nerve invites.
test("K18 (page): the sign-up page refuses an address of a domain beyond ASCII and sends nothing", async ({
  api,
  db,
  page,
  signedInPage,
}, testInfo) => {
  const unicode = `${localOf(emailFor(testInfo, "ab"))}@bücher.de`;
  const admin = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.access_token, { name: "Acme", slug });
  const watch = await watchPage(page);

  // The sign-up page: the address, left, is invalid by the page's rule; the form, filled, sends nothing.
  await page.goto("/sign-up");
  const email = page.getByLabel("Email", { exact: true });
  await email.fill(unicode);
  await email.press("Tab");
  await expect.soft(email, "the sign-up page: Email is invalid").toHaveAccessibleDescription("Email is invalid");
  await page.getByLabel("Set a password", { exact: true }).fill(password);
  const confirm = page.getByLabel("Confirm password", { exact: true });
  await confirm.fill(password);
  const register = () => confirm.press("Enter");
  expect.soft(await sentWithin(page, "POST", "/api/v0/auth/register", register), "the sign-up page: sent").toBe(false);
  expect.soft(await accountsOf(db, unicode), "the sign-up page: no account").toEqual([]);

  // The admin's invitation form: cd@bücher.de, Email is invalid under it, nothing sent; o'brien@example.com, invited.
  await signedInPage(admin);
  await page.goto(`/${slug}/settings/members`);
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(modalDialog(page)).toHaveAccessibleName("Invite people to collaborate");
  const address = page.locator('[id="invitations.0.email"]');
  const send = page.getByRole("dialog").getByRole("button", { name: "Send invitations" });
  const invitations = `/api/v0/workspaces/${slug}/invitations`;
  await address.fill("cd@bücher.de");
  expect
    .soft(await sentWithin(page, "POST", invitations, () => send.click()), "the form: cd@bücher.de sent")
    .toBe(false);
  await expect
    .soft(invitationFormRow(page, 0), "the form: Email is invalid under it")
    .toContainText("Email is invalid");
  await address.fill("o'brien@example.com");
  expect.soft(await statusOf(page, "POST", invitations, () => send.click()), "the form: o'brien@example.com").toBe(201);
  await expect.soft(modalDialog(page), "the form, closed once nerve invited").toHaveCount(0);
  expect
    .soft(await invitationsTo(db, slug), "nerve's invitations: o'brien@example.com's alone")
    .toEqual([{ email: "o'brien@example.com" }]);

  await expectEnded(page, watch);
});

test("K18 (page): another account signing in where the last one signed out lands in its own workspace", async ({
  api,
  page,
  signedInPage,
}, testInfo) => {
  const [aEmail, bEmail] = [emailFor(testInfo, "a"), emailFor(testInfo, "b")];
  const a = await registerOnboarded(api, aEmail);
  const b = await registerOnboarded(api, bEmail);
  const [alpha, beta, own] = [slugFor(testInfo, "alpha"), slugFor(testInfo, "beta"), slugFor(testInfo, "own")];
  const { watch, requests } =
    await test.step("Alpha first: A's landing without a next_path (created first)", async () => {
      // So that following none is told from following Beta.
      await createWorkspace(api, a.access_token, { name: "Alpha", slug: alpha });
      await createWorkspace(api, a.access_token, { name: "Beta", slug: beta });
      await createWorkspace(api, b.access_token, { name: "Own", slug: own });
      await signedInPage(a);
      const watch = await watchPage(page);
      const requests = recordApi(page);
      return { watch, requests };
    });
  const addresses: string[] = [];
  await test.step("The addresses the tab commits, each its path and query, in order", async () => {
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame()) return;
      const { pathname, search } = new URL(frame.url());
      addresses.push(pathname + search);
    });
  });

  await test.step("A, at Beta, signs out by the workspace switcher's menu", async () => {
    // The sign-in page, Beta its next_path (M2 design 3.18). The page's reads are answered first, here and for B
    // below: nerve refuses one whose session has ended meanwhile.
    await page.goto(`/${beta}`);
    await workspaceMenuButton(page).click();
    await readsSettled(requests);
    await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
    await expect.soft(page, "A signed out at Beta: next_path Beta").toHaveURL(addressIs(signInPath(`/${beta}`)));
  });
  await test.step("B signs in there: B's own workspace", async () => {
    // What the tab committed since, read as B lands, holds no address of Beta.
    const signedOut = addresses.length;
    expect(await submitSignIn(page, bEmail, password), "B's sign-in").toBe(200);
    await expect.soft(page, "B, signed in: B's own workspace").toHaveURL(addressIs(`/${own}`));
    const sinceB = addresses.slice(signedOut);
    expect
      .soft(
        sinceB.filter((path) => path.startsWith(`/${beta}`)),
        "B's addresses: none of Beta"
      )
      .toEqual([]);
  });

  await test.step("B opens Beta, within the app (a load would cancel the reads of B's page still out): Workspace not found", async () => {
    // B signs out there: the sign-in page keeps Beta as next_path.
    await readsSettled(requests);
    await moveWithinApp(page, `/${beta}`, () =>
      expect.soft(page.getByText("Workspace not found").first(), "B at Beta: Workspace not found").toBeVisible()
    );
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect
      .soft(page, "B signed out on Workspace not found: next_path Beta")
      .toHaveURL(addressIs(signInPath(`/${beta}`)));
  });
  await test.step("A signs in there: back at Beta", async () => {
    expect(await submitSignIn(page, aEmail, password), "A's sign-in").toBe(200);
    await expect.soft(page, "A, signed in: back at Beta").toHaveURL(addressIs(`/${beta}`));
    await expectEnded(page, watch);
  });
});
