import type { Page } from "@playwright/test";

import { createWorkspace, inviteAndAccept, slugFor } from "../../fixtures/api";
import { secretSealedOf, webhookRowOf, webhooksOf } from "../../fixtures/assert/webhook";
import { accountId, bearer, emailFor, shownNameOf } from "../../fixtures/auth";
import {
  expectQuietConsole,
  failedLoads,
  type PageWatch,
  refuseClipboardWrites,
  requestsElsewhere,
  watchPage,
} from "../../fixtures/browser";
import {
  closedByBackdropClick,
  closedByEscape,
  modalDialog,
  pageBehindHidden,
  sentWithin,
} from "../../fixtures/dialogs";
import { tabTo } from "../../fixtures/intake-focus";
import { tabKey } from "../../fixtures/keys";
import { cancelButton, saveButton } from "../../fixtures/locators/controls";
import { anotherBrowser, registerOnboarded } from "../../fixtures/people";
import { answerTo, bodiesSentTo, sentHeld, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts, toast } from "../../fixtures/toasts";
import { createWebhook } from "../../fixtures/webhook";

// K12, a workspace's webhook pages (M8 design 2 K12, 3.4, 3.6; M8 P4 spec §2.9): the page versions of the API stories
// (k1-webhooks.spec.ts, k2-webhook-delivery.spec.ts; K1's, K6's and K9's pairs, M8 P6 spec §2.10). Here: the create, by
// the keyboard, with nerve's refusals under the URL and the secret shown once; the takeover, before and after, on the
// page and the list. The states of a webhook that is off, the deliveries, the deletion and the keys, the permissions and
// the late answers are in k12-webhook-detail-pages.
// Each property is a soft assertion (K11's precedent), so that a run names every sentence that fails. The receiver is
// the test's own on 127.0.0.1, the e2e server's one admitted address (the local proxy's TUN answers any name). The
// window is taller than the devices' 720 pixels, as H16 (page)'s: at that height Firefox reports the settings' scroll
// area under the takeover's dialogs as a scroll-linked positioning effect, a console warning (M7's handoff to M8).
test.use({ viewport: { width: 1280, height: 1080 } });

/** What page's origin keeps in the browser: localStorage, sessionStorage, IndexedDB's databases by name, cookies. */
async function storageOf(page: Page) {
  const kept = await page.evaluate(async () => {
    const [local, session] = [localStorage, sessionStorage].map((storage) =>
      Object.fromEntries(
        Object.keys(storage)
          .toSorted()
          .map((key) => [key, storage.getItem(key)])
      )
    );
    const databases =
      "databases" in indexedDB ? (await indexedDB.databases()).map(({ name }) => name ?? "").toSorted() : "not listed";
    return { local, session, databases, cookie: document.cookie };
  });
  const cookies = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).toSorted();
  return { ...kept, cookies };
}

/**
 * Checks that page, as it is now, holds a webhook's secret, as it is or after its prefix, in none of the places a page
 * keeps what it showed (M8 P4 spec R3): the text it shows, the values of its fields, its document and its origin's
 * storage. One sentence, which names the places that hold it.
 */
async function expectSecretGone(page: Page, secret: string, where: string): Promise<void> {
  const forms = [secret, secret.slice("nrv_whs_".length)];
  const held = await page.evaluate(() => ({
    text: document.body.innerText,
    values: Array.from(document.querySelectorAll("input, textarea"), (field) =>
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : ""
    ).join("\n"),
  }));
  const places = { ...held, document: await page.content(), storage: JSON.stringify(await storageOf(page)) };
  const holding = Object.entries(places).filter(([, text]) => forms.some((form) => text.includes(form)));
  expect
    .soft(
      holding.map(([place]) => place),
      `the places of ${where} that hold the secret`
    )
    .toEqual([]);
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

/** The text of the paragraph a page shows to a caller who does not own the webhook (M8 P4 spec R1). */
const takeoverNote = /^You are not this webhook's owner\./;
/** What the page says once nerve's answer to a change made the caller the owner. */
const tookOver =
  "You own this webhook now: it delivers what the projects you can see hold, and its earlier deliveries are not yours to see.";

test("K1, K9, K12 (page): an admin creates a webhook by the keyboard, and what is refused is said under its field", async ({
  api,
  browserName,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const tokens = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const adminId = await accountId(api, tokens.access_token);
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  const list = `/api/v0/workspaces/${slug}/webhooks`;
  const key = tabKey(browserName);
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);

  const { dialog, url } =
    await test.step(`The settings' sidebar to Webhooks, and the empty list's own "Add webhook", by the keyboard`, async () => {
      await page.goto(`/${slug}/settings`);
      await page.getByRole("link", { name: "Members", exact: true }).focus();
      await tabTo(page, key, page.getByRole("link", { name: "Webhooks", exact: true }), 3);
      await page.keyboard.press("Enter");
      await expect(page.getByText("No Webhook added yet", { exact: true })).toBeVisible();
      await tabTo(page, key, page.getByRole("button", { name: "Add webhook", exact: true }).last(), 6);
      await page.keyboard.press("Enter");
      const dialog = modalDialog(page);
      await expect(dialog).toHaveAccessibleName("Create webhook");
      const url = dialog.getByRole("textbox", { name: "Payload URL" });
      await expect.soft(url, "the dialog's first focus: the URL").toBeFocused();
      expect.soft(await pageBehindHidden(page), "the page behind the dialog, inert and hidden").toBe(true);
      return { dialog, url };
    });

  const create = dialog.getByRole("button", { name: "Create", exact: true });
  await test.step("A URL without a scheme: no check of the browser's stops it (a text field), Enter sends it as typed", async () => {
    const sent = await bodiesSentTo(page, "POST", list);
    await url.fill("127.0.0.1:9/hook");
    await page.keyboard.press("Enter");
    await expect.soft
      .poll(() => sent, {
        message: "Enter sends the URL without a scheme as typed, the browser's check none",
        timeout: 5_000,
      })
      .toEqual([expect.objectContaining({ url: "127.0.0.1:9/hook" })]);
    expect
      .soft(await url.evaluate((field: HTMLInputElement) => field.validationMessage), "the browser's message")
      .toBe("");
    // nerve's refusals, each under the field, which is invalid, described by it, and has the focus.
    const refusedUnder = async (message: string, what: string) => {
      await expect.soft(dialog.getByText(message, { exact: true }), `${what}: said`).toBeVisible();
      await expect
        .soft(url, `${what}: describes the URL`)
        .toHaveAccessibleDescription(new RegExp(message.replace(".", "\\.")));
      await expect.soft(url, `${what}: the URL invalid`).toHaveAttribute("aria-invalid", "true");
      await expect.soft(url, `${what}: the URL has the focus`).toBeFocused();
    };
    await refusedUnder("This URL cannot be used for a webhook.", "a URL without a scheme");
    await url.fill("http://169.254.169.254/");
    expect
      .soft((await answerTo(page, "POST", list, () => page.keyboard.press("Enter"))).status(), "metadata")
      .toBe(422);
    await refusedUnder("This URL cannot be used for a webhook.", "the metadata address");
    expect.soft(await webhooksOf(db, slug), "the metadata address: no webhook").toEqual([]);
    const taken = await createWebhook(api, tokens.access_token, slug, { url: webhookReceiver.url("/taken") });
    await url.fill(taken.url);
    expect.soft((await answerTo(page, "POST", list, () => create.click())).status(), "another's URL").toBe(409);
    await refusedUnder("Another webhook of this workspace already has this URL.", "another webhook's URL");
    expect
      .soft(await webhooksOf(db, slug), "another webhook's URL: no other")
      .toEqual([{ id: taken.id, url: taken.url }]);
  });

  const shown = dialog.getByRole("button", { name: /nrv_whs_/ });
  const { id, secret } =
    await test.step("The receiver's URL, Work items and Projects: created, its secret shown this once, with the focus", async () => {
      await url.fill(webhookReceiver.url("/hook"));
      await dialog.getByRole("switch", { name: "Work items", exact: true }).click();
      await dialog.getByRole("switch", { name: "Projects", exact: true }).click();
      const answer = await answerTo(page, "POST", list, () => create.click());
      expect(answer.status()).toBe(201);
      const { id, secret } = (await answer.json()) as { id: string; secret: string };
      await expect.soft(dialog, "the secret's screen").toHaveAccessibleName("Webhook created");
      await expect.soft(shown, "the secret shown, with the focus").toBeFocused();
      await expect.soft(shown, "the secret shown").toContainText(secret);
      expect.soft(secret, "the secret's form").toMatch(/^nrv_whs_[\w-]{43}$/);
      return { id, secret };
    });
  await test.step("Copied (Chromium writes once allowed, Firefox and WebKit on a click), said so", async () => {
    // Refused by the browser, said so.
    if (browserName === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await shown.click();
    await expect.soft(toast(page, "Secret key copied to clipboard."), "the copy said").toBeVisible();
    if (browserName === "chromium")
      expect.soft(await page.evaluate(() => navigator.clipboard.readText()), "the clipboard").toBe(secret);
    await dismissToasts(page);
    await refuseClipboardWrites(page);
    await shown.click();
    await expect.soft(toast(page, "Something went wrong. Please try again."), "the refused copy said").toBeVisible();
    await dismissToasts(page);
  });
  await test.step("Only Close closes it; then the secret is nowhere, nor on the new webhook's page", async () => {
    expect.soft(await closedByEscape(page), "Escape closes the secret's screen").toBe(false);
    expect.soft(await closedByBackdropClick(page), "a click beside it closes it").toBe(false);
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expectSecretGone(page, secret, "the list, its dialog closed");
    await page.getByRole("link", { name: webhookReceiver.url("/hook"), exact: true }).click();
    await expect(page.getByRole("button", { name: "Send test delivery", exact: true })).toBeVisible();
    await expectSecretGone(page, secret, "the new webhook's page");
  });

  await test.step("nerve holds it as created", async () => {
    // The URL normalized, the caller's, two kinds of five, on, its secret sealed alone.
    const row = await webhookRowOf(db, id);
    const held = {
      url: row.url,
      callers: row.owner_id === adminId,
      project: row.project,
      issue: row.issue,
      cycle: row.cycle,
      module: row.module,
      issue_comment: row.issue_comment,
      is_active: row.is_active,
    };
    expect.soft(held, "the webhook as nerve holds it").toEqual({
      url: webhookReceiver.url("/hook"),
      callers: true,
      project: true,
      issue: true,
      cycle: false,
      module: false,
      issue_comment: false,
      is_active: true,
    });
    expect.soft(await secretSealedOf(db, id, secret), "its secret").toEqual({ sealed: true, plain_absent: true });
  });

  await test.step("The refusals are this story's failures, and the browser's reports of them", async () => {
    const refused = [`422 POST ${list}`, `422 POST ${list}`, `409 POST ${list}`];
    await expectEnded(page, watch, refused, failedLoads(browserName, 422, 422, 409));
  });
});

// A second admin's page names alice as the owner and says what a change of his does, with the URL now, before anything
// he may change; his change of one kind sends that field alone, and the page says once more that he owns it, as nerve
// records; his new secret shows once, then nowhere; alice's page names bob, and her list's switch asks her first:
// Cancel sends nothing, Take over sends the value she chose.
test("K6, K12 (page): a second admin's page says whose the webhook is before he changes it", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  test.setTimeout(90_000);
  const [aliceEmail, bobEmail] = [emailFor(testInfo, "alice"), emailFor(testInfo, "bob")];
  const alice = await registerOnboarded(api, aliceEmail);
  const bob = await registerOnboarded(api, bobEmail);
  const [aliceId, bobId] = await Promise.all([accountId(api, alice.access_token), accountId(api, bob.access_token)]);
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.access_token, { name: "Acme", slug });
  await inviteAndAccept(api, alice.access_token, slug, { email: bobEmail, token: bob.access_token }, 20);
  const hook = await createWebhook(api, alice.access_token, slug, {
    url: webhookReceiver.url(`/${slug}`),
    issue: true,
  });
  const path = `/api/v0/webhooks/${hook.id}`;
  const detail = `/${slug}/settings/webhooks/${hook.id}`;
  const ownedBy = async () => {
    const { owner_id, updated_by_id, project, issue, is_active } = await webhookRowOf(db, hook.id);
    return [{ owner_id, updated_by_id, project, issue, is_active }];
  };

  // bob's page: alice owns it; what a change of his does, with its URL now.
  const page = await signedInPage(bob);
  const watch = await watchPage(page);
  await page.goto(detail);
  const note = page.getByText(takeoverNote);
  await expect.soft(page.getByText(`Owner: ${shownNameOf(aliceEmail)}`), "the owner, alice").toBeVisible();
  await expect.soft(note, "what his change does, with the URL now").toContainText(`Its URL now: ${hook.url}`);
  // He turns Projects on and saves: that field alone is sent; said once more; he owns it.
  await page.getByRole("switch", { name: "Projects", exact: true }).click();
  const saved = await sentTo(page, "PATCH", path, () => saveButton(page).click());
  expect
    .soft([saved.answer.status(), saved.body], "his change: the field he changed alone")
    .toEqual([200, { project: true }]);
  await expect.soft(toast(page, tookOver), "said once more, once nerve made him the owner").toBeVisible();
  await expect.soft(page.getByText("Owner: you", { exact: true }), "the owner, now").toBeVisible();
  await expect.soft(note, "no note for its owner").toHaveCount(0);
  expect
    .soft(await ownedBy(), "nerve's record of his change")
    .toEqual([{ owner_id: bobId, updated_by_id: bobId, project: true, issue: true, is_active: true }]);
  await dismissToasts(page);

  // A new secret: asked first, shown once, then nowhere.
  await page.getByRole("button", { name: "Regenerate secret", exact: true }).click();
  const dialog = modalDialog(page);
  await expect.soft(dialog, "the question").toHaveAccessibleName("Give this webhook a new secret?");
  const regenerated = await answerTo(page, "POST", `${path}/regenerate-secret`, () =>
    dialog.getByRole("button", { name: "Regenerate", exact: true }).click()
  );
  const { secret } = (await regenerated.json()) as { secret: string };
  await expect.soft(dialog, "the new secret's screen").toHaveAccessibleName("New secret");
  await expect.soft(dialog.getByRole("button", { name: /nrv_whs_/ }), "the new secret").toContainText(secret);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expectSecretGone(page, secret, "bob's page, the new secret's dialog closed");
  expect
    .soft(await secretSealedOf(db, hook.id, secret), "the new secret")
    .toEqual({ sealed: true, plain_absent: true });

  // alice's page: bob owns it, and what a change of hers does. Her list's switch asks first.
  const her = await anotherBrowser(browser, baseURL ?? "", alice);
  const herWatch = await watchPage(her.page);
  await her.page.goto(detail);
  await expect.soft(her.page.getByText(`Owner: ${shownNameOf(bobEmail)}`), "the owner, bob").toBeVisible();
  await expect.soft(her.page.getByText(takeoverNote), "to her, the note").toContainText(`Its URL now: ${hook.url}`);
  await her.page.getByRole("link", { name: "Webhooks", exact: true }).click();
  // the page left has a switch of the same name, which asks nothing below its note
  await expect(her.page.getByRole("button", { name: "Add webhook", exact: true })).toBeVisible();
  const toggle = her.page.getByRole("switch", { name: `Active: ${hook.url}`, exact: true });
  const question = modalDialog(her.page);
  expect
    .soft(await sentWithin(her.page, "PATCH", path, () => toggle.click()), "her press sends nothing yet")
    .toBe(false);
  await expect.soft(question, "asked first").toHaveAccessibleName("Take this webhook over?");
  await expect.soft(question, "what taking it over does").toContainText(`Its URL now: ${hook.url}`);
  const cancel = () => cancelButton(question).click();
  expect.soft(await sentWithin(her.page, "PATCH", path, cancel), "Cancel sends nothing").toBe(false);
  await expect(question).toHaveCount(0);
  await expect.soft(toggle, "still on").toBeChecked();
  await toggle.click();
  const taken = await sentTo(her.page, "PATCH", path, () =>
    question.getByRole("button", { name: "Take over", exact: true }).click()
  );
  expect.soft([taken.answer.status(), taken.body], "Take over: off, as she chose").toEqual([200, { is_active: false }]);
  await expect.soft(toast(her.page, tookOver), "said once more, to her").toBeVisible();
  await expect.soft(toggle, "off").not.toBeChecked();
  expect
    .soft(await ownedBy(), "nerve's record of hers")
    .toEqual([{ owner_id: aliceId, updated_by_id: aliceId, project: true, issue: true, is_active: false }]);

  await expectEnded(page, watch);
  await expectEnded(her.page, herWatch);
  await her.close();
});

// alice's page follows what bob changes of the webhook, but for the kind she has turned on; what she turns on while her
// save is out stays on as nerve answers, still to be saved, and each save sends hers alone.
test("K12 (page): a webhook's form follows another admin's changes and keeps the caller's, those made during a save as well", async ({
  api,
  db,
  signedInPage,
  webhookReceiver,
}, testInfo) => {
  const bobEmail = emailFor(testInfo, "bob");
  const alice = await registerOnboarded(api, emailFor(testInfo, "alice"));
  const bob = await registerOnboarded(api, bobEmail);
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.access_token, { name: "Acme", slug });
  await inviteAndAccept(api, alice.access_token, slug, { email: bobEmail, token: bob.access_token }, 20);
  const hook = await createWebhook(api, alice.access_token, slug, { url: webhookReceiver.url("/hers"), issue: true });
  const path = `/api/v0/webhooks/${hook.id}`;
  const page = await signedInPage(alice);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/settings/webhooks/${hook.id}`);
  const url = page.getByRole("textbox", { name: "Payload URL" });
  const kind = (name: string) => page.getByRole("switch", { name, exact: true });
  await expect(url).toHaveValue(hook.url);

  await kind("Cycles").click();
  const his = { url: webhookReceiver.url("/his"), project: true, issue: false };
  const changed = await api.PATCH("/api/v0/webhooks/{webhook_id}", {
    params: { path: { webhook_id: hook.id } },
    body: his,
    headers: bearer(bob.access_token),
  });
  expect(changed.response.status).toBe(200);
  // The network goes away and comes back: the page reads the webhook again, but for a read of the last two seconds.
  await expect(async () => {
    await page.context().setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await page.context().setOffline(false);
    await expect(page.getByText(his.url, { exact: true }), "his URL, in the page's heading").toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 15_000 });
  await expect.soft(url, "his URL").toHaveValue(his.url);
  await expect.soft(kind("Projects"), "the kind he turned on").toBeChecked();
  await expect.soft(kind("Work items"), "the one he turned off").not.toBeChecked();
  await expect.soft(kind("Cycles"), "hers").toBeChecked();

  const saving = await sentHeld(page, "PATCH", path, () => saveButton(page).click());
  expect.soft(saving.body, "her save: hers alone").toEqual({ cycle: true });
  await kind("Modules").click();
  expect((await saving.release()).status()).toBe(200);
  await expect.soft(toast(page, tookOver), "saved").toBeVisible();
  await expect.soft(kind("Modules"), "turned on meanwhile").toBeChecked();
  const again = await sentTo(page, "PATCH", path, () => saveButton(page).click());
  expect.soft([again.answer.status(), again.body], "her next save").toEqual([200, { module: true }]);
  await expect.soft(saveButton(page), "nothing more to save").toBeDisabled();
  const { project, issue, cycle, module, url: kept } = await webhookRowOf(db, hook.id);
  expect.soft({ project, issue, cycle, module, url: kept }, "nerve's").toEqual({ ...his, cycle: true, module: true });
  await expectEnded(page, watch);
});
