/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Page } from "@playwright/test";

import { addressIs } from "../../fixtures/auth-pages";
import { expectQuietConsole, requestsElsewhere, watchPage, type PageWatch } from "../../fixtures/browser";
import { recordApi, toast } from "../../fixtures/cycle-pages";
import { modalDialog, shownWithin } from "../../fixtures/dialogs";
import {
  detailReads,
  intakePath,
  intakeWorld,
  readsOf,
  rowName,
  shownRows,
  submitNamed,
} from "../../fixtures/intake-pages";
import { deleteButton } from "../../fixtures/locators/controls";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { holdRouteModule } from "../../fixtures/route-modules";
import { answerTo, holdAnswer } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { createWebhook } from "../../fixtures/webhook";
import { readsSettled } from "../../fixtures/workspace-view-pages";

// K18, correctness and safety (M8 P5 spec §2.11's "pages", §2.14 item 4; the controller's ruling of 2026-12-10 on re-115
// m4 ②): a late answer does not take the place of the user's navigation, on the real app (HydratedRouter, its routes'
// modules loaded lazily). A link to a route whose module is not in yet leaves the navigation pending, the page it
// leaves drawn, and the router, not the window nor the drawing, knows it: the intake's list, answered then, selects
// no first row (a replace would cancel the user's push), and a webhook's deletion, answered then, neither says so nor
// goes back to the list. Each part holds the module of the route the link goes to (holdRouteModule, the build's route
// manifest), and lets the rest through only once that module is asked for and held. Its addresses are read as it
// lands, before the next step. Each property is a soft assertion (K11's precedent), so that a run names every sentence
// that fails.

/** The addresses page's main frame commits from now on, each its path and query, in order (a load, a push, a replace, a POP). */
function addressesOf(page: Page): string[] {
  const addresses: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const { pathname, search } = new URL(frame.url());
    addresses.push(pathname + search);
  });
  return addresses;
}

/** The address page shows now: its path and query. */
const shownAddress = (page: Page) => {
  const { pathname, search } = new URL(page.url());
  return pathname + search;
};

/** How many entries the tab's history has. */
const historyLength = (page: Page) => page.evaluate(() => window.history.length);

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

// Alice's link pending, its route's module held: the intake's list answered meanwhile selects no first row, and she
// lands on Web's work items, one entry more in her history, never at an intake address with inboxIssueId; Back returns
// to the intake as she left it. On a webhook's page, her link to Members pending, the webhook deleted meanwhile says
// nothing and moves nothing; she lands on Members, one entry more, never at the webhooks' list.
test("K18 (page): a link pending, its module held, does not land after another move", async ({
  api,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const { alice, bob, slug, web } = await intakeWorld(api, testInfo);
  const [a1, a2] = await submitNamed(api, bob.token, web.id, ["A1", "A2"]);
  const hook = await createWebhook(api, alice.token, slug, { url: webhookReceiver.url("/hook") });
  const [intake, issues] = [intakePath(slug, web.id), `/${slug}/projects/${web.id}/issues`];
  const [list, detail, members] = [
    `/${slug}/settings/webhooks`,
    `/${slug}/settings/webhooks/${hook.id}`,
    `/${slug}/settings/members`,
  ];
  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  const addresses = addressesOf(page);

  // The intake, nothing selected, its list's read held; the sidebar's Work items pressed, its module held: pending.
  const releaseList = await holdAnswer(page, "GET", `/api/v0/projects/${web.id}/intake-issues`);
  const issuesModule = await holdRouteModule(page, ":workspaceSlug/projects/:projectId/issues");
  await page.goto(intake);
  const workItems = mainSidebar(page)
    .getByRole("link", { name: "Work items", exact: true })
    .and(page.locator(`a[href="${issues}"]`));
  await expect(workItems).toBeVisible();
  const left = shownAddress(page);
  const before = await historyLength(page);
  await workItems.click();
  await expect.poll(() => issuesModule.held.length, { message: "the work items' module, asked for and held" }).toBe(1);
  // The list answered while she is on her way: its rows drawn on the intake, still drawn; then the module let through.
  await releaseList();
  await expect.poll(() => shownRows(page)).toEqual([a2, a1].map(rowName));
  issuesModule.release();
  await expect.soft(page, "the intake part: she lands").toHaveURL(addressIs(issues));
  const landed = [...addresses];
  expect.soft(shownAddress(page), "the intake part: the address is Web's work items").toBe(issues);
  expect.soft((await historyLength(page)) - before, "the intake part: one entry more, hers").toBe(1);
  expect
    .soft(
      landed.filter((address) => address.startsWith(intake) && address.includes("inboxIssueId=")),
      "the intake part: no intake address with inboxIssueId"
    )
    .toEqual([]);
  // Back: the first address committed is the intake as she left it, nothing selected (the page then selects its first
  // row by a replace, as it does at rest: its moment is not this story's).
  const backFrom = addresses.length;
  await page.goBack();
  await expect.poll(() => addresses.length, { message: "Back committed" }).toBeGreaterThan(backFrom);
  expect.soft(addresses[backFrom], "the intake part: Back's first address, the intake she left").toBe(left);
  expect.soft(left.includes("inboxIssueId="), "the intake she left: nothing selected").toBe(false);
  // Back on the intake, its first row selected; its detail's reads all sent and answered before the next load, which
  // would cancel those still out.
  await expect
    .soft(page, "back on the intake: its first row selected")
    .toHaveURL(addressIs(new RegExp(`inboxIssueId=${a2.id}`)));
  await expect
    .poll(() => readsOf(recorded().requests, a2.id), { message: "A2's detail read" })
    .toEqual(detailReads(a2.id));
  await readsSettled(recorded);

  // The webhook's page; the settings' Members pressed, its module held: pending. Deleted meanwhile, by its dialog.
  const membersModule = await holdRouteModule(page, ":workspaceSlug/settings/members");
  await page.goto(detail);
  const del = page.getByRole("button", { name: "Delete webhook", exact: true });
  await expect(del).toBeVisible();
  const from = await historyLength(page);
  const sinceDetail = addresses.length;
  await page.getByRole("link", { name: "Members", exact: true }).click();
  await expect.poll(() => membersModule.held.length, { message: "Members' module, asked for and held" }).toBe(1);
  await del.click();
  const dialog = modalDialog(page);
  await expect(dialog).toHaveAccessibleName("Delete this webhook?");
  const deleted = await answerTo(page, "DELETE", `/api/v0/webhooks/${hook.id}`, () => deleteButton(dialog).click());
  expect(deleted.status()).toBe(204);
  const [stamped] = await db.query("SELECT deleted_at IS NOT NULL AS deleted FROM webhooks WHERE id = $1", [hook.id]);
  expect.soft(stamped, "nerve's record of the deletion").toEqual({ deleted: true });
  expect
    .soft(await shownWithin(toast(page, "The webhook is deleted.")), "the webhook part: said meanwhile")
    .toBe(false);
  expect.soft(shownAddress(page), "the webhook part: the address meanwhile, the webhook's").toBe(detail);
  membersModule.release();
  await expect.soft(page, "the webhook part: she lands").toHaveURL(addressIs(members));
  const landedMembers = addresses.slice(sinceDetail);
  expect.soft(shownAddress(page), "the webhook part: the address is Members").toBe(members);
  expect.soft((await historyLength(page)) - from, "the webhook part: one entry more, hers").toBe(1);
  expect
    .soft(
      landedMembers.filter((address) => address === list),
      "the webhook part: no webhooks' list"
    )
    .toEqual([]);

  await expectEnded(page, watch);
});
