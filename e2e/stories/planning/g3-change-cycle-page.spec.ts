import type { Page } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { createProject, createWorkspace, slugFor } from "../../fixtures/api";
import { expectCycles, type CycleRow } from "../../fixtures/assert/planning";
import { emailFor } from "../../fixtures/auth";
import { expectQuietConsole, failedLoads, watchPage } from "../../fixtures/browser";
import {
  calendarOf,
  chooseFromMenu,
  cyclePagesWorld,
  cyclePath,
  cycleSection,
  cyclesPath,
  entriesOf,
  itemMenu,
  linkedCycles,
  menuEntries,
  openCyclesList,
  pickDays,
  rowMenusKept,
  sectionToggle,
  shownDay,
  shownDays,
  turnCycles,
} from "../../fixtures/cycle-pages";
import { createCycle, cycleCalls } from "../../fixtures/cycles";
import { nerveDay } from "../../fixtures/days";
import {
  announced,
  closedByEscape,
  closedWithin,
  enabledWithin,
  modalDialog,
  shownWithin,
} from "../../fixtures/dialogs";
import { cancelButton, deleteButton } from "../../fixtures/locators/controls";
import { titleField } from "../../fixtures/locators/issue-dialog";
import {
  APP,
  FAVORITES,
  PROJECT,
  PROJECT_CYCLES,
  PROJECT_MEMBER,
  VISIT,
  WORKSPACE,
  valued,
} from "../../fixtures/mounts";
import { registerOnboarded, seenBy } from "../../fixtures/people";
import { bodiesSentTo, recordApi, sentHeld, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts, toast } from "../../fixtures/toasts";

// G3's page version (M6 P5a spec 2.5, 2.6, 2.9, R8, R12): a project's cycles changed by their dialog and by a cycle's
// sidebar, and deleted, by its member in his browser, a row's menu opened by its button and by a right-click (M3
// handoff 3); and the page of a cycle nerve does not have, which S2 covered
// until the cycle pages read nerve's API (P5a T9). The API version is g3-update-delete-cycle.spec.ts; both assert the
// same rows.

/** rows with the cycle of name changed as to says. */
function changed(rows: CycleRow[], name: string, to: Partial<CycleRow>): CycleRow[] {
  return rows.map((c) => (c.name === name ? { ...c, ...to } : c));
}

/** A cycle's row as the stories create it: undeleted, not archived, without a description, made by owner. */
function made(name: string, start: string, end: string, sort_order: number, owner: string): CycleRow {
  return { name, description: "", start, end, sort_order, archived: false, deleted: false, owner, by: owner };
}

test("G3 (page): mem changes a cycle by its dialog and on its page, and deletes it", async ({
  api,
  baseURL,
  browser,
  browserName,
  db,
  signedInPage,
}, testInfo) => {
  // 37 s on CI
  test.setTimeout(90_000);
  const { admin, mem, nia, gus, wanda, slug, web, token } = await cyclePagesWorld(api, testInfo);
  const path = cyclesPath(slug, web.id);
  let rows: CycleRow[] = [];
  const day = (n: number) => nerveDay(web.created_at, n);
  const [a1, a14, a20, a25, b1, b14] = [day(30), day(43), day(49), day(54), day(61), day(74)];
  const { alpha, beta, done } =
    await test.step("Alpha, mem's, and Beta, the admin's, a month and two months ahead by nerve's clock (a1 to a14, b1 to b14)", async () => {
      // Done, the admin's, ended in 2025.
      const alpha = await createCycle(api, mem.tokens.access_token, web.id, {
        name: "Alpha",
        start_date: a1,
        end_date: a14,
      });
      const beta = await createCycle(api, token, web.id, {
        name: "Beta",
        start_date: b1,
        end_date: b14,
      });
      const done = await createCycle(api, token, web.id, {
        name: "Done",
        start_date: "2025-01-01",
        end_date: "2025-01-14",
      });
      rows = [
        made("Alpha", a1, a14, 65535, mem.email),
        made("Beta", b1, b14, 55535, admin.email),
        made("Done", "2025-01-01", "2025-01-14", 45535, admin.email),
      ];
      await expectCycles(db, web.id, rows);
      return { alpha, beta, done };
    });

  const { page, watch, upcomingEntries } =
    await test.step("mem's menus: Alpha, his, offers its change and its deletion; Beta, the admin's, its change alone", async () => {
      // Done, completed, neither, only its archive. None may be archived but Done.
      const page = await signedInPage(mem.tokens);
      const watch = await watchPage(page);
      await page.goto(path);
      await expect.poll(() => linkedCycles(cycleSection(page, "Upcoming cycle"))).toEqual([alpha.id, beta.id]);
      await sectionToggle(page, "Completed cycle").click();
      const upcomingEntries = ["Edit", "Open in new tab", "Copy link", "Archive (disabled)"];
      expect([
        await menuEntries(page, "Alpha"),
        await menuEntries(page, "Beta"),
        await menuEntries(page, "Done"),
      ]).toEqual([[...upcomingEntries, "Delete"], upcomingEntries, ["Open in new tab", "Copy link", "Archive"]]);
      return { page, watch, upcomingEntries };
    });

  const { dialog, name } =
    await test.step("Each row's right-click menu stays in the page while closed, inert", async () => {
      // None is shown to assistive technology, and none of its entries takes the focus (M3 handoff 3, ruling F-14).
      // A right-click on Beta's row opens its menu, the same entries as its button's, none focused before an arrow
      // comes to the first; Escape closes it, the focus back on the row's link, and it is inert again. Its Edit opens
      // Beta's dialog, named for a change and holding Beta, which Escape closes.
      await expect(page.getByRole("menu")).toHaveCount(0);
      expect(await rowMenusKept(page)).toEqual({ entries: 12, focusable: 0 });
      const betaLink = page.locator(`a[href="${cyclePath(slug, web.id, beta.id)}"]`);
      await betaLink.click({ button: "right" });
      const rowMenu = page.getByRole("menu");
      expect(await entriesOf(rowMenu)).toEqual(upcomingEntries);
      await expect(rowMenu).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(rowMenu.getByRole("menuitem", { name: "Edit", exact: true })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(rowMenu).toHaveCount(0);
      await expect(betaLink).toBeFocused();
      expect(await rowMenusKept(page)).toEqual({ entries: 12, focusable: 0 });
      await betaLink.click({ button: "right" });
      await rowMenu.getByRole("menuitem", { name: "Edit", exact: true }).click();
      await expect(rowMenu).toHaveCount(0);
      const dialog = modalDialog(page);
      await expect(dialog).toHaveAccessibleName("Update cycle");
      const name = titleField(dialog);
      await expect(name).toHaveValue("Beta");
      expect(await closedByEscape(page)).toBe(true);
      return { dialog, name };
    });

  const alphaPath = `/api/v0/cycles/${alpha.id}`;
  await test.step("Alpha's dialog, named for a change, holds Alpha", async () => {
    // Renamed Sprint A and its end moved to a20, it sends those alone, the days as a pair, and waits for nerve; it
    // closes once nerve has changed it, and says so.
    await chooseFromMenu(page, "Alpha", "Edit");
    await expect(dialog).toHaveAccessibleName("Update cycle");
    await expect(name).toHaveValue("Alpha");
    const formDays = dialog.getByRole("button", { name: "Date range", exact: true });
    await expect(formDays).toContainText(shownDay(a14));
    await name.fill("Sprint A");
    await pickDays(page, formDays, [a1, a20]);
    await name.click();
    const update = dialog.getByRole("button", { name: "Update cycle", exact: true });
    const renamed = await sentHeld(page, "PATCH", alphaPath, () => update.click());
    expect(renamed.body).toEqual({ name: "Sprint A", start_date: a1, end_date: a20 });
    expect(await closedByEscape(page)).toBe(false);
    expect(await enabledWithin(cancelButton(dialog))).toBe(false);
    expect((await renamed.release()).status()).toBe(200);
    expect(await closedWithin(page)).toBe(true);
    await expect(toast(page, "Cycle updated successfully.")).toBeVisible();
    await expect(itemMenu(page, "Sprint A")).toBeVisible();
    rows = changed(rows, "Alpha", { name: "Sprint A", end: a20 });
    await expectCycles(db, web.id, rows);
  });

  await test.step("The others' menus, each in a browser of his own: the admin may delete Sprint A, mem's, and Beta, his", async () => {
    // Nia, another member, changes them and deletes neither; Web's guest, and a workspace admin who is its guest,
    // change none.
    const menusOf = (email: string, want: string[][]) =>
      seenBy(browser, baseURL ?? "", api, email, path, async (other) => {
        await expect.poll(() => linkedCycles(cycleSection(other, "Upcoming cycle"))).toEqual([alpha.id, beta.id]);
        expect([await menuEntries(other, "Sprint A"), await menuEntries(other, "Beta")], email).toEqual(want);
      });
    const reads = ["Open in new tab", "Copy link"];
    await menusOf(admin.email, [
      [...upcomingEntries, "Delete"],
      [...upcomingEntries, "Delete"],
    ]);
    await menusOf(nia.email, [upcomingEntries, upcomingEntries]);
    await menusOf(gus.email, [reads, reads]);
    await menusOf(wanda.email, [reads, reads]);
  });

  const days = page.getByRole("button", { name: "Date range", exact: true });
  await test.step("On Sprint A's page, its sidebar's days picked again, to end on Beta's first day, b1", async () => {
    // Nerve refuses the overlap, said, and the days are nerve's again; nothing is written.
    await dismissToasts(page);
    await page.getByRole("link").filter({ hasText: "Sprint A" }).first().click();
    await expectArrival(page, cyclePath(slug, web.id, alpha.id));
    await expect(page.getByRole("heading", { name: "Sprint A", exact: true })).toBeVisible();
    await expect(days).toHaveText(shownDays(a1, a20));
    const overlap = await sentTo(page, "PATCH", alphaPath, () => pickDays(page, days, [a1, b1]));
    expect([overlap.answer.status(), overlap.body]).toEqual([409, { start_date: a1, end_date: b1 }]);
    await expect(toast(page, "These dates overlap another cycle of this project.")).toBeVisible();
    await expect(days).toHaveText(shownDays(a1, a20));
    expect(await shownWithin(toast(page, "Cycle updated successfully."))).toBe(false);
    await expectCycles(db, web.id, rows);
  });

  await test.step("Moved to end on a25, the days picked show while nerve answers and no other may be picked", async () => {
    // Only once nerve has changed them does the sidebar say so.
    await dismissToasts(page);
    const moved = await sentHeld(page, "PATCH", alphaPath, () => pickDays(page, days, [a1, a25]));
    expect(moved.body).toEqual({ start_date: a1, end_date: a25 });
    await expect(days).toBeDisabled();
    await expect(days).toHaveText(shownDays(a1, a25));
    expect(await shownWithin(toast(page, "Cycle updated successfully."))).toBe(false);
    expect((await moved.release()).status()).toBe(200);
    await expect(toast(page, "Cycle updated successfully.")).toBeVisible();
    await expect(days).toBeEnabled();
    await expect(days).toHaveText(shownDays(a1, a25));
    rows = changed(rows, "Sprint A", { end: a25 });
    await expectCycles(db, web.id, rows);
  });

  await test.step("Done's page, from the list: its days, ended, may not be changed, and its menu offers no change", async () => {
    await openCyclesList(page, slug, web.id);
    await sectionToggle(page, "Completed cycle").click();
    await page.locator(`a[href="${cyclePath(slug, web.id, done.id)}"]`).click();
    await expect(page.getByRole("heading", { name: "Done", exact: true })).toBeVisible();
    await expect(days).toBeDisabled();
    expect(await menuEntries(page, "Done")).toEqual(["Open in new tab", "Copy link", "Archive"]);
  });

  await test.step("Sprint A's deletion asked for, Web's cycles turned off meanwhile", async () => {
    // Nerve refuses it, said beside the dialog, which stays; Cancel closes it. Turned on again, the deletion waits
    // for nerve, Escape not closing its dialog nor Cancel enabled; once nerve has deleted it, the dialog closes,
    // says so, and Sprint A is listed no more.
    await openCyclesList(page, slug, web.id);
    await chooseFromMenu(page, "Sprint A", "Delete");
    await expect(dialog).toHaveAccessibleName("Delete cycle");
    await expect(dialog).toContainText("Sprint A");
    await turnCycles(api, token, web, false);
    const confirm = deleteButton(dialog);
    const off = await sentTo(page, "DELETE", alphaPath, () => confirm.click());
    expect(off.answer.status()).toBe(409);
    const refusal = toast(page, "Cycles are turned off in this project. Turn them on to change them.");
    await expect(refusal).toBeVisible();
    expect(await announced(refusal)).toBe(true);
    expect(await closedWithin(page)).toBe(false);
    await expectCycles(db, web.id, rows);
    await cancelButton(dialog).click();
    expect(await closedWithin(page)).toBe(true);
    await turnCycles(api, token, web, true);
    await chooseFromMenu(page, "Sprint A", "Delete");
    const deletion = await sentHeld(page, "DELETE", alphaPath, () => confirm.click());
    expect(await closedByEscape(page)).toBe(false);
    expect(await enabledWithin(cancelButton(dialog))).toBe(false);
    expect((await deletion.release()).status()).toBe(204);
    expect(await closedWithin(page)).toBe(true);
    await expect(toast(page, "Cycle deleted successfully.")).toBeVisible();
    await expect.poll(() => linkedCycles(cycleSection(page, "Upcoming cycle"))).toEqual([beta.id]);
    rows = changed(rows, "Sprint A", { deleted: true });
    await expectCycles(db, web.id, rows);
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
      [`409 PATCH ${alphaPath}`, `409 DELETE ${alphaPath}`],
      [],
      [],
    ]);
    await expectQuietConsole(page, watch, { errors: failedLoads(browserName, 409, 409) });
  });
});

// Draft, a cycle of no days, is given two on its page by its admin: the first picked alone is sent nowhere and dropped
// as its calendar closes, two picked from none are sent once, as a pair; Now, in progress, ends on the one later day
// picked, its start gone by and kept, sent once too.
test("G3 (page): a cycle of no days is given two on its page by its admin", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo, "admin");
  const tokens = await registerOnboarded(api, email);
  const token = tokens.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const web = await createProject(api, token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, token, web, true);
  // Now, from five days ago to five ahead by nerve's clock; the days Draft is given are a month ahead.
  const day = (n: number) => nerveDay(web.created_at, n);
  const [ago, ahead, later, d1, d14] = [day(-5), day(5), day(9), day(30), day(43)];
  const now = await createCycle(api, token, web.id, { name: "Now", start_date: ago, end_date: ahead });
  const draft = await createCycle(api, token, web.id, { name: "Draft" });

  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto(cyclePath(slug, web.id, draft.id));
  const days = page.getByRole("button", { name: "Date range", exact: true });
  const updated = toast(page, "Cycle updated successfully.");
  await expect(days).toContainText("Start date");
  const draftPath = `/api/v0/cycles/${draft.id}`;
  const draftSent = await bodiesSentTo(page, "PATCH", draftPath);
  await pickDays(page, days, [d1]);
  await expect(days).toHaveText(shownDay(d1));
  await page.keyboard.press("Escape");
  await expect(calendarOf(page)).toBeHidden();
  await expect(days).toContainText("Start date");
  const dated = await sentTo(page, "PATCH", draftPath, () => pickDays(page, days, [d1, d14]));
  expect([dated.answer.status(), dated.body]).toEqual([200, { start_date: d1, end_date: d14 }]);
  await expect(updated).toBeVisible();
  await expect(days).toHaveText(shownDays(d1, d14));
  expect(draftSent).toEqual([{ start_date: d1, end_date: d14 }]);

  await dismissToasts(page);
  await openCyclesList(page, slug, web.id);
  await page
    .locator(`a[href="${cyclePath(slug, web.id, now.id)}"]`)
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Now", exact: true })).toBeVisible();
  await expect(days).toHaveText(shownDays(ago, ahead));
  const nowPath = `/api/v0/cycles/${now.id}`;
  const nowSent = await bodiesSentTo(page, "PATCH", nowPath);
  const ended = await sentTo(page, "PATCH", nowPath, () => pickDays(page, days, [later]));
  expect([ended.answer.status(), ended.body]).toEqual([200, { start_date: ago, end_date: later }]);
  await expect(updated).toBeVisible();
  await expect(days).toHaveText(shownDays(ago, later));
  expect(nowSent).toEqual([{ start_date: ago, end_date: later }]);
  await expectCycles(db, web.id, [made("Now", ago, later, 65535, email), made("Draft", d1, d14, 55535, email)]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// The address of Gone, a cycle of Web deleted, says that the cycle does not exist and leads to Web's cycles; the page
// asks nerve's API alone, its reads of the cycle and of its progress not found, and logs nothing else.
test("G3 (page): a deleted cycle's address says so and leads to Web's cycles", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo, "admin"));
  const token = tokens.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const web = await createProject(api, token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, token, web, true);
  const gone = await createCycle(api, token, web.id, { name: "Gone" });
  expect(await cycleCalls(api).remove(token, gone.id), "Gone deleted").toEqual({ status: 204 });

  const page: Page = await signedInPage(tokens);
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  const path = cyclePath(slug, web.id, gone.id);
  await page.goto(path);
  await expect(page.getByText("Cycle does not exist", { exact: true })).toBeVisible();
  // What the page loads, exactly: the app's, the workspace's, the project's and its cycles, then the cycle and its
  // progress, both not found; nothing outside /api/v0 (S2's cycle entry, M6 P5a T9).
  const cycle = `/api/v0/cycles/${gone.id}`;
  const expected = [
    ...APP,
    ...WORKSPACE,
    ...FAVORITES,
    ...PROJECT,
    ...PROJECT_MEMBER,
    ...PROJECT_CYCLES,
    ...VISIT,
    `GET ${cycle}`,
    `GET ${cycle}/progress`,
  ].map((request) => valued(request, { [slug]: "{slug}", [web.id]: "{project}" }));
  await expect.poll(recorded).toEqual({ pending: 0, requests: expected.toSorted() });
  expect(watch.apiFailures.toSorted()).toEqual([`404 GET ${cycle}`, `404 GET ${cycle}/progress`]);
  expect([watch.oldApiRequests, watch.pageErrors, watch.cspViolations]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch, { errors: failedLoads(browserName, 404, 404) });
  // Its button leads to Web's cycles, of which there is none.
  await page.getByRole("button", { name: "View other cycles", exact: true }).click();
  await expectArrival(page, cyclesPath(slug, web.id));
  await expect(page.getByText("Group and timebox your work in Cycles.", { exact: true })).toBeVisible();
});
