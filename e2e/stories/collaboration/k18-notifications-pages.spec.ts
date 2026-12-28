/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Page } from "@playwright/test";

import {
  addProjectMembers,
  answer,
  archiveProject,
  createProject,
  projectMembershipOf,
  projectMemberWrites,
} from "../../fixtures/api";
import { bearer } from "../../fixtures/auth";
import { expectQuietConsole, requestsElsewhere, watchPage, type PageWatch } from "../../fixtures/browser";
import type { Database } from "../../fixtures/db";
import {
  browsePath,
  emptyRecents,
  recentLinks,
  recents,
  rowImages,
  tourTaken,
  visitOf,
} from "../../fixtures/home-pages";
import { submitIntakeIssue } from "../../fixtures/intake";
import { intakeEntry, intakeWorld } from "../../fixtures/intake-pages";
import { createIssue } from "../../fixtures/issues";
import { displayButton } from "../../fixtures/locators/list-controls";
import { cardSaying, notificationWorld, notificationsPath } from "../../fixtures/notification-pages";
import {
  allNotificationsMarked,
  listNotifications,
  notificationUpdated,
  notificationsListed,
  notificationsSent,
  type Notification,
} from "../../fixtures/notifications";
import { seenBy } from "../../fixtures/people";
import { recordVisit } from "../../fixtures/recent-visits";
import { readsSettled, recordApi } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { toast } from "../../fixtures/toasts";

// K18, correctness and safety (M8 design 2 K18, §15 D; M8 P5 spec §2.14 item 2): notifications and states. The
// archived view lists every archived notification, snoozed or not (§2.7, D2): snoozed applies to the ones not archived,
// both asked for together is refused, and Mark all read of the archived marks a snoozed one too. The intake's pending
// count is read again as the tab shows again, past SWR's 5 seconds (§2.10, D1). An archived project's states are listed
// to its members (§2.8, §2.9, D3): its work item's peek names its state, read-only, and the home's Recents draw it,
// reading the archived projects once and the project's states once (the owner's (c): 1 + N); one who is not its member
// reads none of them. Each property is a soft assertion (K11's precedent), so that a run names every sentence that fails.

/** The notification of notes whose change is of field. */
function noteOf(notes: readonly Notification[], field: string): Notification {
  const note = notes.find((n) => n.data.change.field === field);
  if (!note) throw new Error(`no notification of ${field}`);
  return note;
}

/** A moment a day from now (ISO): a snooze not over while the story runs. */
const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

/** Whether the notification of id is read, as its row holds it. */
async function readNow(db: Database, id: string): Promise<boolean | undefined> {
  const [row] = await db.query<{ read: boolean }>(
    "SELECT read_at IS NOT NULL AS read FROM notifications WHERE id = $1",
    [id]
  );
  return row?.read;
}

/** The states of the project of projectId as nerve holds them, its triage state aside, in their order: id and name. */
const statesHeld = (db: Database, projectId: string) =>
  db.query<{ id: string; name: string }>(
    `SELECT id::text, name FROM states WHERE project_id = $1 AND "group" <> 'triage' AND deleted_at IS NULL
      ORDER BY sequence, id`,
    [projectId]
  );

/** Opens the view menu of page's head and toggles its item, then closes it by Escape (H6's). */
async function toggleView(page: Page, item: "Show archived" | "Show snoozed"): Promise<void> {
  await displayButton(page).click();
  await page.getByRole("button", { name: item, exact: true }).click();
  await page.keyboard.press("Escape");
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

// Bob's notification archived and snoozed is listed with archived=true, and with neither snoozed=false nor
// snoozed=true of the ones not archived; archived=true with snoozed=true is refused, 422 not_allowed on snoozed; Mark
// all read with archived=true marks it; Old, archived, lists its states to bob, its member, as nerve holds them.
test("K18 (API): a notification both archived and snoozed is listed as archived, not as snoozed", async ({
  api,
  db,
}, testInfo) => {
  const { alice, bob, slug, web } = await notificationWorld(api, testInfo);
  await createIssue(api, alice.token, web.id, { name: "Fix", assignee_ids: [bob.id] });
  const shelved = noteOf(await notificationsSent(api, bob.token, slug, 2), "assignees").id;
  expect((await notificationUpdated(api, bob.token, shelved, { archived: true })).status).toBe(200);
  expect((await notificationUpdated(api, bob.token, shelved, { snoozed_till: tomorrow() })).status).toBe(200);
  const listed = async (query: { archived: boolean; snoozed?: boolean }) =>
    (await listNotifications(api, bob.token, slug, query)).data.map((note) => note.id);

  expect.soft(await listed({ archived: true }), "archived=true: it").toEqual([shelved]);
  expect.soft(await listed({ archived: false, snoozed: false }), "snoozed=false: not it").not.toContain(shelved);
  expect.soft(await listed({ archived: false, snoozed: true }), "snoozed=true: not it").not.toContain(shelved);
  expect
    .soft(await notificationsListed(api, bob.token, slug, { archived: true, snoozed: true }), "both true")
    .toEqual({ status: 422, code: "validation_failed", errors: [{ field: "snoozed", code: "not_allowed" }] });
  expect
    .soft(await allNotificationsMarked(api, bob.token, slug, { archived: true }), "Mark all read, archived=true")
    .toEqual({ status: 200, marked: 1 });
  expect.soft(await readNow(db, shelved), "nerve: it is read").toBe(true);

  // Old, bob's, archived: its states, to him, as nerve holds them.
  const old = await createProject(api, alice.token, slug, { name: "Old", identifier: "OLD" });
  await addProjectMembers(api, alice.token, old.id, [{ member_id: bob.id, role: 15 }]);
  await archiveProject(api, alice.token, old.id);
  const held = await statesHeld(db, old.id);
  expect(held.length, "Old's states").toBeGreaterThan(0);
  const { data, error, response } = await api.GET("/api/v0/projects/{project_id}/states", {
    params: { path: { project_id: old.id } },
    headers: bearer(bob.token),
  });
  const states = data?.data.map(({ id, name }) => ({ id, name }));
  expect.soft({ ...answer(response, error), states }, "Old's states, to bob").toEqual({ status: 200, states: held });
});

test("K18 (page): bob's notification of his assignment, archived and snoozed by him through the API, is in his archived view with its Till; marked read there it stays, read, as nerve holds it", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const { alice, bob, slug, web } = await notificationWorld(api, testInfo);
  const fix = await createIssue(api, alice.token, web.id, { name: "Fix", assignee_ids: [bob.id] });
  const assigned = noteOf(await notificationsSent(api, bob.token, slug, 2), "assignees").id;
  expect((await notificationUpdated(api, bob.token, assigned, { archived: true })).status).toBe(200);
  expect((await notificationUpdated(api, bob.token, assigned, { snoozed_till: tomorrow() })).status).toBe(200);
  const ref = `WEB-${fix.sequence_id} Fix`;

  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(notificationsPath(slug));
  await expect(cardSaying(page, "Alice created the work item")).toBeVisible();
  await toggleView(page, "Show archived");
  const card = cardSaying(page, "Alice assigned Bob");
  await expect.soft(card, "the archived view: the snoozed one").toHaveCount(1);
  await expect.soft(card, "the archived view: its Till").toContainText("Till ");
  await card.hover();
  await card.getByRole("button", { name: `Mark ${ref} read`, exact: true }).click();
  await expect(toast(page, "Notification marked as read")).toBeVisible();
  await expect
    .soft(card.getByRole("button", { name: `Mark ${ref} unread`, exact: true }), "marked read: it stays, read")
    .toHaveCount(1);
  expect.soft(await readNow(db, assigned), "nerve: it is read").toBe(true);

  await expectEnded(page, watch);
});

test("K18 (page): alice's sidebar says Web's intake has one pending; bob submits another through the API, and as her tab shows again, SWR's 5 seconds past, the counts are read once more and say two", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { alice, bob, slug, web } = await intakeWorld(api, testInfo);
  await submitIntakeIssue(api, bob.token, web.id, { name: "First" });

  // Her clock is the page's own, so that the story lets SWR's 5 seconds of focus pass without waiting them out.
  const page = await signedInPage(alice.tokens);
  await page.clock.install();
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects/${web.id}/issues`);
  await expect(intakeEntry(page, slug, web.id, 1)).toBeVisible();
  const counts = `GET /api/v0/workspaces/${slug}/intake-counts`;
  const reads = () => watch.apiRequests.filter((request) => request === counts).length;
  const before = reads();

  await submitIntakeIssue(api, bob.token, web.id, { name: "Second" });
  await page.clock.fastForward("00:10");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.soft(intakeEntry(page, slug, web.id, 2), "shown again: two pending").toBeVisible();
  expect.soft(reads() - before, "shown again: the counts read once more").toBe(1);

  await expectEnded(page, watch);
});

// Note, assigned to bob in Old, which alice then archives: bob's notification's peek says State: Backlog, read-only;
// his home's Recents draw Note's state, reading his archived projects once and Old's states once; walt, once Old's
// member, who visited Note, finds it no more on his home and reads none of Old's states.
test("K18 (page): the peek of a notification of an archived project's work item is read-only", async ({
  api,
  baseURL,
  browser,
  db,
  signedInPage,
}, testInfo) => {
  const { alice, bob, walt, slug } = await notificationWorld(api, testInfo);
  const old = await createProject(api, alice.token, slug, { name: "Old", identifier: "OLD" });
  await addProjectMembers(api, alice.token, old.id, [
    { member_id: bob.id, role: 15 },
    { member_id: walt.id, role: 15 },
  ]);
  const note = await createIssue(api, alice.token, old.id, { name: "Note", assignee_ids: [bob.id] });
  await notificationsSent(api, bob.token, slug, 2);
  await Promise.all([tourTaken(api, bob.token), tourTaken(api, walt.token)]);
  await recordVisit(api, bob.token, visitOf("issue", note));
  await recordVisit(api, walt.token, visitOf("issue", note));
  // walt leaves Old (alice removes him); then alice archives it.
  const walts = await projectMembershipOf(api, alice.token, old.id, walt.id);
  expect(await projectMemberWrites(api, old.id).remove(alice.token, walts)).toEqual({ status: 204 });
  await archiveProject(api, alice.token, old.id);
  const [state] = await db.query<{ name: string }>(
    "SELECT s.name FROM issues i JOIN states s ON s.id = i.state_id WHERE i.id = $1",
    [note.id]
  );
  const shown = `State: ${state?.name}`;
  const noteLink = browsePath(slug, old, note);
  const archivedRead = `GET /api/v0/workspaces/${slug}/projects?archived=true`;
  const statesRead = `GET /api/v0/projects/${old.id}/states`;

  // bob's home: Note's row draws its state; the home read his archived projects once and Old's states once.
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  await page.goto(`/${slug}`);
  await expect.poll(() => recentLinks(page)).toContain(noteLink);
  await expect.soft.poll(() => rowImages(page, noteLink), { message: "Note's row: its state" }).toContain(shown);
  await readsSettled(recorded);
  const home = recorded().requests;
  expect
    .soft(
      home.filter((request) => request === archivedRead),
      "the home: his archived projects, once"
    )
    .toEqual([archivedRead]);
  expect
    .soft(
      home.filter((request) => request === statesRead),
      "the home: Old's states, once"
    )
    .toEqual([statesRead]);

  // bob's notifications page: Note's peek, its state named, read-only.
  await page.goto(notificationsPath(slug));
  await cardSaying(page, "Alice assigned Bob").getByRole("button").first().click();
  const peek = page.getByRole("region", { name: "Preview", exact: true });
  await expect(peek.getByRole("button", { name: `Copy ID: OLD-${note.sequence_id}`, exact: true })).toBeVisible();
  await expect
    .soft(peek.getByRole("button", { name: shown, exact: true }), "the peek: its state, read-only")
    .toBeDisabled();
  await expectEnded(page, watch);

  // walt's home: Note, his one visit, no more (nerve lists only what he sees now: listRecentVisits), and none of Old's
  // states read.
  await seenBy(browser, baseURL ?? "", api, walt.email, `/${slug}`, async (seen, seenWatch) => {
    await expect.soft(recents(seen).getByText(emptyRecents.All, { exact: true }), "walt's Recents: none").toBeVisible();
    expect.soft(await recentLinks(seen), "walt's Recents: no Note").toEqual([]);
    expect
      .soft(
        seenWatch.apiRequests.filter((request) => request === statesRead),
        "walt: Old's states"
      )
      .toEqual([]);
  });
});
