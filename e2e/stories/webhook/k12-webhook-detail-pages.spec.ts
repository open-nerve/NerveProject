import type { Page } from "@playwright/test";

import { addressIs, expectArrival, moveWithinApp } from "../../fixtures/addresses";
import { createWorkspace, inviteAndAccept, slugFor } from "../../fixtures/api";
import { deliveryLogsOf } from "../../fixtures/assert/webhook";
import { accountId, emailFor } from "../../fixtures/auth";
import { expectQuietConsole, failedLoads, type PageWatch, requestsElsewhere, watchPage } from "../../fixtures/browser";
import { closedByEscape, modalDialog, shownWithin } from "../../fixtures/dialogs";
import { tabTo } from "../../fixtures/intake-focus";
import { tabKey } from "../../fixtures/keys";
import { deleteButton } from "../../fixtures/locators/controls";
import { anotherBrowser, registerOnboarded } from "../../fixtures/people";
import { answerTo, holdAnswer, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts, toast } from "../../fixtures/toasts";
import { createWebhook } from "../../fixtures/webhook";

// K12, a workspace's webhook pages (M8 design 2 K12, 3.6, 3.7; M8 P4 spec §2.9), continued from k12-webhook-pages:
// the test delivery and the delivery log, the owner's alone; the deletion, and a webhook's page keyed by its id; the
// permissions (the route's workspace alone, the settings' gate) and a list answered late, after a move to another
// workspace; the states of a webhook that is off. Each property is a soft assertion (K11's precedent). The receiver is
// the test's own on 127.0.0.1. The window is taller than the devices' 720 pixels, as H16 (page)'s, so that a webhook's
// page does not overflow the settings' scroll area: a press on its last button scrolls it, and Firefox reports that as
// a scroll-linked positioning effect, a console warning (M7's handoff to M8). At 1080 pixels the page is still 51
// pixels taller than the area (1037 in 986, t9-probe-ff-where); at 1440 nothing scrolls.
test.use({ viewport: { width: 1280, height: 1440 } });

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

/** What a page says of a webhook it does not show: not found, with nothing to do to it. */
const notFound = "This webhook could not be found.";

/** The actions a webhook's page and its log give: none of them on a page that does not show it. */
async function actionsOn(page: Page): Promise<number> {
  const names = ["Send test delivery", "Regenerate secret", "Delete webhook", "Save", "Refresh"];
  const counts = await Promise.all([
    ...names.map((name) => page.getByRole("button", { name, exact: true }).count()),
    page.getByRole("link", { name: "See its delivery log", exact: true }).count(),
    page.getByRole("switch").count(),
  ]);
  return counts.reduce((sum, count) => sum + count, 0);
}

// The owner's test delivery is said queued and reaches the receiver; its delivery log, reached by the keyboard, lists
// it, a test delivery answered 200, opened to its five headers and its body as text; another admin reads that the log
// is the owner's and none of her rows, and his test delivery is said queued, its record the owner's.
test("K7, K12 (page): the owner sends a test delivery and delivers it again from the log", async ({
  api,
  baseURL,
  browser,
  browserName,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const [aliceEmail, bobEmail] = [emailFor(testInfo, "alice"), emailFor(testInfo, "bob")];
  const alice = await registerOnboarded(api, aliceEmail);
  const bob = await registerOnboarded(api, bobEmail);
  const aliceId = await accountId(api, alice.access_token);
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.access_token, { name: "Acme", slug });
  await inviteAndAccept(api, alice.access_token, slug, { email: bobEmail, token: bob.access_token }, 20);
  const hook = await createWebhook(api, alice.access_token, slug, { url: webhookReceiver.url(`/${slug}`) });
  const path = `/api/v0/webhooks/${hook.id}`;
  const detail = `/${slug}/settings/webhooks/${hook.id}`;
  const logged = () =>
    db.query<{ count: number }>("SELECT count(*)::int AS count FROM webhook_logs WHERE webhook_id = $1", [hook.id]);

  // alice, its owner: the test delivery, said queued, reaches the receiver, and its log holds its request.
  const page = await signedInPage(alice);
  const watch = await watchPage(page);
  await page.goto(detail);
  const ping = page.getByRole("button", { name: "Send test delivery", exact: true });
  expect((await answerTo(page, "POST", `${path}/ping`, () => ping.click())).status()).toBe(202);
  await expect.soft(toast(page, "A test delivery is queued."), "queued, said").toBeVisible();
  const [received] = await webhookReceiver.received(1);
  expect.soft(received?.headers["x-nerve-event"], "the receiver's request").toBe("webhook.ping");
  await expect.poll(logged, { message: "nerve logged the request", timeout: 10_000 }).toEqual([{ count: 1 }]);
  expect
    .soft(await deliveryLogsOf(db, hook.id), "its row: alice's, 200")
    .toEqual([{ owner_id: aliceId, response_status: 200 }]);
  await dismissToasts(page);
  // Her delivery log by the keyboard: the test delivery, 200; opened, its five headers and its body as text.
  await ping.focus();
  await tabTo(page, tabKey(browserName), page.getByRole("link", { name: "See its delivery log", exact: true }), 2);
  await page.keyboard.press("Enter");
  await expectArrival(page, new RegExp(`${detail}/deliveries$`));
  const row = page.getByRole("button", { name: /Test delivery/ });
  await expect.soft(row, "the test delivery, answered 200").toContainText(/Attempt 1\s*200/);
  await row.press("Enter");
  await expect.soft(row, "opened").toHaveAttribute("aria-expanded", "true");
  const opened = page.locator(`[id="${await row.getAttribute("aria-controls")}"]`);
  const headers = ["Content-Type", "User-Agent", "X-Nerve-Event", "X-Nerve-Delivery", "X-Nerve-Signature"];
  expect.soft(await opened.locator("dt").allTextContents(), "its headers").toEqual(headers);
  await expect.soft(opened.locator("pre").first(), "its body, as text").toContainText('"type":"webhook.ping"');

  // bob, another admin: the log is the owner's, none of her rows; his test delivery's record is the owner's too.
  const his = await anotherBrowser(browser, baseURL ?? "", bob);
  const hisWatch = await watchPage(his.page);
  await his.page.goto(`${detail}/deliveries`);
  const theOwners =
    "The delivery log is only for the webhook's owner: here are only the records of the times you owned it.";
  await expect.soft(his.page.getByText(theOwners, { exact: true }), "to bob: the log is the owner's").toBeVisible();
  await expect.soft(his.page.getByText("No deliveries yet.", { exact: true }), "to bob: none of hers").toBeVisible();
  await expect.soft(his.page.getByRole("button", { name: /Test delivery/ }), "to bob: her row").toHaveCount(0);
  await his.page.getByRole("link", { name: "Back to the webhook", exact: true }).click();
  const hisPing = his.page.getByRole("button", { name: "Send test delivery", exact: true });
  expect((await answerTo(his.page, "POST", `${path}/ping`, () => hisPing.click())).status()).toBe(202);
  const queuedNotOwner = "A test delivery is queued. Its record is only for the webhook's owner.";
  await expect.soft(toast(his.page, queuedNotOwner), "to bob: queued, its record the owner's").toBeVisible();
  expect.soft((await webhookReceiver.received(2)).length, "the receiver's second test delivery").toBe(2);
  const [owner] = await db.query("SELECT owner_id = $2 AS hers FROM webhooks WHERE id = $1", [hook.id, hook.owner_id]);
  expect.soft(owner, "a test delivery takes nothing over").toEqual({ hers: true });

  await expectEnded(page, watch);
  await expectEnded(his.page, hisWatch);
  await his.close();
});

// Back from A's page, its deletion's dialog open, to B's shows B's page and no dialog; on A again, the dialog is
// named, Escape gives the focus back to Delete, and the deletion says so and replaces A's page with the list, Back
// going to B's; nerve stamps the deletion, and A's address then says it cannot find it.
test("K12 (page): Back between two webhooks' pages ends the dialog of the page left", async ({
  api,
  browserName,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const tokens = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  const a = await createWebhook(api, tokens.access_token, slug, { url: webhookReceiver.url("/a") });
  const b = await createWebhook(api, tokens.access_token, slug, { url: webhookReceiver.url("/b") });
  const [pathA, pathB] = [`/${slug}/settings/webhooks/${a.id}`, `/${slug}/settings/webhooks/${b.id}`];
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  const dialog = modalDialog(page);
  const del = page.getByRole("button", { name: "Delete webhook", exact: true });
  const showing = (url: string) => page.getByText(url, { exact: true });

  // From the list to B's page, then A's (a link the app does not have); A's deletion opened; Back to B's.
  await page.goto(`/${slug}/settings/webhooks`);
  await page.getByRole("link", { name: b.url, exact: true }).click();
  await expectArrival(page, new RegExp(`${pathB}$`));
  await expect(del).toBeVisible();
  await moveWithinApp(page, pathA, showing(a.url));
  await del.click();
  await expect(dialog).toHaveAccessibleName("Delete this webhook?");
  await page.goBack();
  await expectArrival(page, new RegExp(`${pathB}$`));
  await expect.soft(showing(b.url), "Back: B's page").toBeVisible();
  await expect.soft(dialog, "Back: no dialog of A's on B's page").toHaveCount(0);

  // A's again: its dialog, named; Escape gives the focus back; deleted, said, the list in its place.
  await page.goForward();
  await expect(showing(a.url)).toBeVisible();
  await del.click();
  await expect.soft(dialog, "the deletion's dialog").toHaveAccessibleName("Delete this webhook?");
  expect.soft(await closedByEscape(page), "Escape closes it").toBe(true);
  await expect.soft(del, "the focus, back on Delete").toBeFocused();
  await del.press("Enter");
  const deleted = await answerTo(page, "DELETE", `/api/v0/webhooks/${a.id}`, () => deleteButton(dialog).click());
  expect(deleted.status()).toBe(204);
  await expect.soft(page, "the list, in A's place").toHaveURL(addressIs(new RegExp(`/${slug}/settings/webhooks$`)));
  await expect.soft(toast(page, "The webhook is deleted."), "said").toBeVisible();
  await expect.soft(page.getByRole("link", { name: a.url, exact: true }), "A, off the list").toHaveCount(0);
  await page.goBack();
  await expect.soft(page, "Back: B's page, not A's").toHaveURL(addressIs(new RegExp(`${pathB}$`)));
  const [stamped] = await db.query("SELECT deleted_at IS NOT NULL AS deleted FROM webhooks WHERE id = $1", [a.id]);
  expect.soft(stamped, "nerve's record of the deletion").toEqual({ deleted: true });
  // A's address: not found, nothing to do.
  await page.goto(pathA);
  await expect.soft(page.getByText(notFound, { exact: true }), "A's address: not found").toBeVisible();
  expect.soft(await actionsOn(page), "A's address: its actions").toBe(0);

  await expectEnded(page, watch, [`404 GET /api/v0/webhooks/${a.id}`], failedLoads(browserName, 404));
});

// An admin of two workspaces, at the other's address, finds neither a webhook of the first nor its log, nor anything
// to do to it; a member of the first is not let into the webhooks' pages, which ask nerve for nothing of them; the
// first's list, answered after a move to the other's, puts nothing of it in the other's.
test("K12 (page): an admin at another workspace's address finds no webhook of the first", async ({
  api,
  baseURL,
  browser,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const admin = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const memberEmail = emailFor(testInfo, "member");
  const member = await registerOnboarded(api, memberEmail);
  const [x, y] = [slugFor(testInfo, "x"), slugFor(testInfo, "y")];
  await createWorkspace(api, admin.access_token, { name: "Xeno", slug: x });
  await createWorkspace(api, admin.access_token, { name: "Yarn", slug: y });
  await inviteAndAccept(api, admin.access_token, x, { email: memberEmail, token: member.access_token }, 15);
  const ofX = await createWebhook(api, admin.access_token, x, { url: webhookReceiver.url("/x") });
  const ofY = await createWebhook(api, admin.access_token, y, { url: webhookReceiver.url("/y") });
  const page = await signedInPage(admin);
  const watch = await watchPage(page);

  // X's webhook at Y's address, and its log there: not found, nothing to do (nerve answers its admin 200).
  await page.goto(`/${y}/settings/webhooks/${ofX.id}`);
  await expect.soft(page.getByText(notFound, { exact: true }), "X's webhook at Y's address: not found").toBeVisible();
  expect.soft(await actionsOn(page), "X's webhook at Y's address: its actions").toBe(0);
  await page.goto(`/${y}/settings/webhooks/${ofX.id}/deliveries`);
  await expect.soft(page.getByText(notFound, { exact: true }), "X's log at Y's address: not found").toBeVisible();
  expect.soft(await actionsOn(page), "X's log at Y's address: its actions").toBe(0);

  // A member of X: the settings' gate on the list and on a webhook's log; nothing of webhooks asked.
  const theMember = await anotherBrowser(browser, baseURL ?? "", member);
  const memberWatch = await watchPage(theMember.page);
  const gate = theMember.page.getByRole("heading", { name: "Oops! You are not authorized to view this page" });
  await theMember.page.goto(`/${x}/settings/webhooks`);
  await expect.soft(gate, "to a member: the list's gate").toBeVisible();
  await theMember.page.goto(`/${x}/settings/webhooks/${ofX.id}/deliveries`);
  await expect.soft(gate, "to a member: the log's gate").toBeVisible();
  const asked = memberWatch.apiRequests.filter((request) => request.includes("/webhooks"));
  expect.soft(asked, "to a member: requests of webhooks").toEqual([]);
  await expectEnded(theMember.page, memberWatch);
  await theMember.close();

  // X's list asked, its answer held; a move to Y's list, which shows Y's; X's answer let through: Y's list as it was.
  await page.goto(`/${x}/settings`);
  const listOfX = `/api/v0/workspaces/${x}/webhooks`;
  const release = await holdAnswer(page, "GET", listOfX);
  await moveWithinApp(page, `/${x}/settings/webhooks`, () =>
    expect.poll(() => watch.apiRequests).toContain(`GET ${listOfX}`)
  );
  await moveWithinApp(page, `/${y}/settings/webhooks`, page.getByRole("link", { name: ofY.url, exact: true }));
  const answered = page.waitForResponse((response) => new URL(response.url()).pathname === listOfX);
  await release();
  await answered;
  const xShown = await shownWithin(page.getByRole("link", { name: ofX.url, exact: true }));
  expect.soft(xShown, "X's late list on Y's page").toBe(false);
  await expect.soft(page.getByRole("link", { name: ofY.url, exact: true }), "Y's list as it was").toBeVisible();

  await expectEnded(page, watch);
});

// A webhook off for each of nerve's reasons says why on its page, since when it failed and how often, and that what
// was queued then ends; a secret it cannot use is said with the way to a new one, which turns it on again; turned on
// by its switch, nerve clears its failures.
test("K12 (page): a webhook that nerve turned off says why on its page", async ({
  api,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const tokens = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  const hook = await createWebhook(api, tokens.access_token, slug, { url: webhookReceiver.url(`/${slug}`) });
  const path = `/api/v0/webhooks/${hook.id}`;
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  // the fingerprint of the instance's key, which sealed the secret
  const [sealedBy] = await db.query<{ k: Buffer }>("SELECT secret_key_id AS k FROM webhooks WHERE id = $1", [hook.id]);
  const state = () =>
    db.query(
      `SELECT is_active, disabled_reason, consecutive_failures, failing_since IS NULL AS no_failure, secret_key_id = $2
         AS current_key FROM webhooks WHERE id = $1`,
      [hook.id, sealedBy?.k]
    );
  const on = [{ is_active: true, disabled_reason: null, consecutive_failures: 0, no_failure: true, current_key: true }];

  // Each state is set by SQL to check what the page shows of it alone (M8 P4 spec R8): the deliveries that write these
  // columns are K5's, K15's and the delivery chain's tests'. Each keeps the table's CHECKs: failures counted with the
  // moment of the first, or neither ((consecutive_failures = 0) = (failing_since IS NULL), 00057), and one of the four
  // reasons (00058:48), the webhook off. The moment is the run's clock's, three hours ago.
  const offFor = async (reason: string, said: string | RegExp) => {
    await db.query(
      `UPDATE webhooks SET is_active = false, disabled_reason = $2, consecutive_failures = 7,
         failing_since = now() - interval '3 hours' WHERE id = $1`,
      [hook.id, reason]
    );
    await page.goto(`/${slug}/settings/webhooks/${hook.id}`);
    await expect.soft(page.getByText(said), `off, ${reason}: why`).toBeVisible();
    const queued =
      "The deliveries queued for it end as their turn comes while it is off; turning it on again does not send them.";
    await expect.soft(page.getByText(queued, { exact: true }), `off, ${reason}: what was queued`).toBeVisible();
  };
  await offFor("failures", /^Turned off: no delivery has succeeded since .+ at .+, and 7 failed in a row\.$/);
  await offFor("owner_not_admin", "Turned off: its owner is no longer an admin of this workspace.");
  await offFor("backlog", "Turned off: its deliveries fell behind their events by more than this instance allows.");

  // Its secret sealed by another key than the instance's (16 bytes of another fingerprint), so that nerve answers
  // secret_available false: said, with the way to a new secret, which turns it on again.
  await db.query("UPDATE webhooks SET secret_key_id = decode(md5(random()::text), 'hex') WHERE id = $1", [hook.id]);
  await offFor(
    "secret_unavailable",
    "Turned off: its secret can no longer be opened, as this instance's signing key changed. A new secret turns it on again."
  );
  const unusable = page.getByText(/^Its secret can no longer be used: this instance's signing key changed/);
  await expect.soft(unusable, "its secret unusable, said").toBeVisible();
  await page.getByRole("button", { name: "Give it a new secret", exact: true }).click();
  const dialog = modalDialog(page);
  const regenerated = await answerTo(page, "POST", `${path}/regenerate-secret`, () =>
    dialog.getByRole("button", { name: "Regenerate", exact: true }).click()
  );
  expect.soft(regenerated.status(), "a new secret, given").toBe(200);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.soft(unusable, "a new secret: usable").toHaveCount(0);
  await expect.soft(page.getByText("Active", { exact: true }), "a new secret: on").toBeVisible();
  expect.soft(await state(), "a new secret: on, its failures cleared, sealed by the instance's key").toEqual(on);

  // Off for its backlog, turned on by its switch: nerve clears its failures and its reason.
  await offFor("backlog", "Turned off: its deliveries fell behind their events by more than this instance allows.");
  const toggle = page.getByRole("switch", { name: `Active: ${hook.url}`, exact: true });
  const turned = await sentTo(page, "PATCH", path, () => toggle.click());
  expect.soft([turned.answer.status(), turned.body], "turned on: the value chosen").toEqual([200, { is_active: true }]);
  await expect.soft(page.getByText("Active", { exact: true }), "turned on: on").toBeVisible();
  expect.soft(await state(), "turned on: on, its failures cleared").toEqual(on);
  await expectEnded(page, watch);
});
