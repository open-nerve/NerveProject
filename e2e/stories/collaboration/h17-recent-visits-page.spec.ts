/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Locator, Page } from "@playwright/test";

import { createWorkspace, slugFor } from "../../fixtures/api";
import { anotherTabSignsIn } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { expectQuietConsole, watchPage, type PageWatch } from "../../fixtures/browser";
import { cyclesPath, failedLoads, recordApi } from "../../fixtures/cycle-pages";
import { sentWithin, shownWithin } from "../../fixtures/dialogs";
import { favoritesWorld } from "../../fixtures/favorite-pages";
import {
  browsePath,
  chooseRecents,
  clickPrevented,
  emptyRecents,
  failRecentsReads,
  issuesPath,
  recentLink,
  recentLinks,
  recents,
  recentsFilter,
  recentsPath,
  recentsWorld,
  rowImages,
  storedVisits,
  tourTaken,
  visitOf,
  visitPath,
  visitRoute,
} from "../../fixtures/home-pages";
import { expectHeaderOf, intakePath, intakeRow, selecting } from "../../fixtures/intake-pages";
import { createIssue, issueDeleted } from "../../fixtures/issues";
import { retryButton } from "../../fixtures/locators/controls";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { modulesPath } from "../../fixtures/module-pages";
import { VISIT } from "../../fixtures/mounts";
import { recordVisit } from "../../fixtures/recent-visits";
import { answerTo, holdAnswer, moveWithinApp } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { listedViews, pageMain, viewsPath } from "../../fixtures/view-pages";
import { readsSettled } from "../../fixtures/workspace-view-pages";
import { switchWorkspace } from "../../fixtures/workspace-pages";

// H17's page version, one's recent visits (M7 design 2, 3.9; M7/P7 spec 2.8–2.10, R11, R13, R14): the page records
// the caller's entry into a project, once as he moves among its pages and again as he enters another, by Back and
// Forward too, and a work item's page as it shows its work item, each body its target's kind and id alone; a peek, the
// intake's selection and a work item's address in the intake, the settings and the archives record none. A record
// aborted on its way or refused says nothing, and a new session records the entry anew, as its account's. The home's
// Recents, the caller's, every role's, read at every mount and by each filter's own query, write nothing: the rows of
// both kinds in nerve's order, a revisit moving its row up, a deleted work item's gone; why a read failed, with Retry,
// while nothing is held, the rows held while something is; each filter's own empty words. A work item's row peeks at it
// on the home when its project is the caller's, not archived (the project's labels read for it), and follows its link
// otherwise, an archived project's held in the store too; Ctrl/⌘ and the middle button are the browser's. The API
// version is h17-recent-visits.spec.ts.

/** The menu's button of the row of name on page's own list, a cycle's, a module's or a view's. */
function rowMenu(page: Page, name: string): Locator {
  return pageMain(page).getByRole("button", { name: `${name} options`, exact: true });
}

/** How many visits watch saw the page record (VISIT). */
function visitsSent(watch: PageWatch): number {
  return watch.apiRequests.filter((request) => VISIT.includes(request)).length;
}

/** The reads of recent visits in the workspace of slug among requests (recordApi's, sorted), each with its query. */
function recentsReads(requests: readonly string[], slug: string): string[] {
  const read = `GET ${recentsPath(slug)}`;
  return requests.filter((request) => request === read || request.startsWith(`${read}?`));
}

/** A toast, any. */
function anyToast(page: Page): Locator {
  return page.getByLabel("Notifications", { exact: true }).getByRole("dialog");
}

test("H17 (page): alice's page records her visits of projects and work items, once an entry, and nothing else", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await recentsWorld(api, testInfo);
  const { alice, slug, web, app, old, fix, spec, ship, ask } = w;
  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  const sent = () => visitsSent(watch);

  await test.step("Spec's page, loaded: its visit, not Web's (the work item's page is outside its project's layout)", async () => {
    await page.goto(browsePath(slug, web, spec));
    await expect(issueTitle(page)).toHaveValue("Spec");
    await expect.poll(sent).toBe(1);
  });
  await test.step("Web entered: its visit, once, as she moves among its pages", async () => {
    // Selects Ask in its intake and peeks at Fix.
    await moveWithinApp(page, issuesPath(slug, web.id), issueRow(page, fix.id));
    await expect.poll(sent).toBe(2);
    await moveWithinApp(page, cyclesPath(slug, web.id), rowMenu(page, "Sprint"));
    await moveWithinApp(page, modulesPath(slug, web.id), rowMenu(page, "Core"));
    await moveWithinApp(page, viewsPath(slug, web.id), () => expect.poll(() => listedViews(page)).toEqual(["Triage"]));
    await moveWithinApp(page, intakePath(slug, web.id), intakeRow(page, ask));
    await intakeRow(page, ask).click();
    await expectArrival(page, selecting(ask));
    await expectHeaderOf(page, ask);
    await moveWithinApp(page, issuesPath(slug, web.id), issueRow(page, fix.id));
    await issueRow(page, fix.id).getByText("Fix", { exact: true }).click();
    await expect(issueTitle(peekView(page))).toHaveValue("Fix");
    await closePeekButton(page).click();
    await expect(closePeekButton(page)).toHaveCount(0);
    expect(sent()).toBe(2);
  });
  await test.step("Ask's address: in the intake, it goes to the intake's page selecting Ask, Web entered again", async () => {
    // Ask not recorded.
    await moveWithinApp(page, browsePath(slug, web, ask), () => expectHeaderOf(page, ask));
    await expectArrival(page, selecting(ask));
    await expect.poll(sent).toBe(3);
  });
  await test.step("Web's settings, its archived work items, outside its layout, and Old's page, archived: none", async () => {
    const settings = `/${slug}/settings/projects/${web.id}`;
    const zones = await answerTo(page, "GET", "/api/v0/timezones", () =>
      moveWithinApp(page, settings, () => expect(page.locator("#name")).toHaveValue(web.name))
    );
    expect(zones.status()).toBe(200);
    const archives = `/${slug}/projects/${web.id}/archives/issues`;
    const archived = await answerTo(page, "GET", `/api/v0/projects/${web.id}/issues`, () =>
      moveWithinApp(page, archives, page.locator(`a[aria-current="page"][href="${archives}"]`))
    );
    expect(new URL(archived.url()).searchParams.get("archived")).toBe("true");
    await moveWithinApp(page, issuesPath(slug, old.id), page.getByText("This project is archived"));
    expect(sent()).toBe(3);
  });

  const bodies = await test.step("Each body read as it leaves, every page's code loaded", async () => {
    // Web and App entered, Back to Web, Forward to App, Fix's page.
    const bodies = await visitRoute(page);
    await moveWithinApp(page, issuesPath(slug, web.id), issueRow(page, fix.id));
    await moveWithinApp(page, issuesPath(slug, app.id), issueRow(page, ship.id));
    await page.goBack();
    await expect(issueRow(page, fix.id)).toBeVisible();
    await page.goForward();
    await expect(issueRow(page, ship.id)).toBeVisible();
    const fixed = await answerTo(page, "POST", visitPath, () =>
      moveWithinApp(page, browsePath(slug, web, fix), () => expect(issueTitle(page)).toHaveValue("Fix"))
    );
    expect(fixed.status()).toBe(204);
    return bodies;
  });
  await test.step("Spec's page again, its lookup's answer held", async () => {
    // What SWR kept of her first visit is not this visit's lookup's answer.
    const release = await holdAnswer(page, "GET", `/api/v0/workspaces/${slug}/issues/WEB-${spec.sequence_id}`);
    const early = await sentWithin(page, "POST", visitPath, () =>
      moveWithinApp(page, browsePath(slug, web, spec), () => expect(issueTitle(page)).toHaveCount(0))
    );
    expect(early, "Spec recorded before its lookup answered").toBe(false);
    expect((await answerTo(page, "POST", visitPath, release)).status()).toBe(204);
    await expect(issueTitle(page)).toHaveValue("Spec");
    const [webVisit, appVisit] = [visitOf("project", web), visitOf("project", app)];
    const issueVisits = [visitOf("issue", fix), visitOf("issue", spec)];
    expect(bodies).toEqual([webVisit, appVisit, webVisit, appVisit, ...issueVisits]);
    expect(sent()).toBe(9);
    expect(await storedVisits(db, alice.id, w.acme.id)).toEqual([
      visitOf("issue", spec),
      webVisit,
      appVisit,
      visitOf("issue", fix),
    ]);
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
});

test("H17 (page): a record aborted or refused says nothing, and a new session records its own", async ({
  api,
  browserName,
  context,
  db,
  signedInPage,
}, testInfo) => {
  const w = await recentsWorld(api, testInfo);
  const { alice, bob, slug, web, app, fix, ship } = w;
  const page = await signedInPage(alice.tokens);
  const watch = await watchPage(page);
  await test.step("Her home, loaded: no recents; Web entered, and back home, read again, Web's row", async () => {
    await page.goto(`/${slug}`);
    await expect(recents(page).getByText(emptyRecents.All, { exact: true })).toBeVisible();
    const entered = await answerTo(page, "POST", visitPath, () =>
      moveWithinApp(page, issuesPath(slug, web.id), issueRow(page, fix.id))
    );
    expect(entered.status()).toBe(204);
    await moveWithinApp(page, `/${slug}`, () =>
      expect.poll(() => recentLinks(page)).toEqual([issuesPath(slug, web.id)])
    );
  });

  const bodies =
    await test.step("From here (the home's and a project's code loaded): her next record aborted, the one after refused", async () => {
      // Her next two reads of her recents failing. App entered: its record aborted, as by the network (M7/P7 spec
      // 2.8; fix2).
      const bodies = await visitRoute(page, ["abort", 403]);
      await failRecentsReads(page, slug, 2);
      const aborted = page.waitForEvent("requestfailed", (request) => new URL(request.url()).pathname === visitPath);
      await moveWithinApp(page, issuesPath(slug, app.id), issueRow(page, ship.id));
      const error = (await aborted).failure()?.errorText ?? "";
      testInfo.annotations.push({ type: `the aborted record's error in ${browserName}`, description: error });
      expect(await shownWithin(anyToast(page)), "a toast of the aborted record").toBe(false);
      expect(watch.apiFailures, "the aborted record is no failure of the page's").toEqual([]);
      return bodies;
    });

  await test.step("Home: All read again, refused: the rows held stay, no failure", async () => {
    // Work items, never read, refused: why, and Retry.
    const reread = await answerTo(page, "GET", recentsPath(slug), () => moveWithinApp(page, `/${slug}`, recents(page)));
    expect(reread.status()).toBe(500);
    expect(await shownWithin(recents(page).getByRole("alert")), "a failure shown over the rows held").toBe(false);
    expect(await recentLinks(page)).toEqual([issuesPath(slug, web.id)]);
    expect((await chooseRecents(page, slug, "All", "Work items")).status()).toBe(500);
    await expect(recents(page).getByRole("alert")).toHaveText("Recents could not be loaded");
    const retry = retryButton(recents(page));
    expect((await answerTo(page, "GET", recentsPath(slug), () => retry.click())).status()).toBe(200);
    await expect(recents(page).getByText(emptyRecents["Work items"], { exact: true })).toBeVisible();
    await expect(recents(page).getByRole("alert")).toHaveCount(0);
  });

  await test.step("Web entered again: nerve refuses the record (403), a failure of the page's, which says nothing of it", async () => {
    const refused = await answerTo(page, "POST", visitPath, () =>
      moveWithinApp(page, issuesPath(slug, web.id), issueRow(page, fix.id))
    );
    expect(refused.status()).toBe(403);
    expect(await shownWithin(anyToast(page)), "a toast of the refused record").toBe(false);
  });
  await test.step("Another tab signs bob in, whose page this becomes: his entry into Web, recorded anew (R29), as his", async () => {
    const anew = await answerTo(page, "POST", visitPath, async () => {
      await (await anotherTabSignsIn(context, api, bob.email)).close();
    });
    expect(anew.status()).toBe(204);
    await expect(issueRow(page, fix.id)).toBeVisible();
    expect(bodies).toEqual([visitOf("project", app), visitOf("project", web), visitOf("project", web)]);
    expect(await storedVisits(db, alice.id, w.acme.id), "hers: App's aborted, Web's refused").toEqual([
      visitOf("project", web),
    ]);
    expect(await storedVisits(db, bob.id, w.acme.id)).toEqual([visitOf("project", web)]);
    const failedRead = `500 GET ${recentsPath(slug)}`;
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([
      [failedRead, failedRead, `403 POST ${visitPath}`],
      [],
      [],
    ]);
  });
  await test.step("What the browser itself logs of the answers of 500 and 403 (Chromium's and WebKit's; Firefox's none)", async () => {
    const failing = "Failed to load resource: the server responded with a status of 500 (Internal Server Error)";
    const loads = browserName === "firefox" ? [] : [failing, failing];
    await expectQuietConsole(page, watch, { errors: [...loads, ...failedLoads(browserName, 403)] });
  });
});

test("H17 (page): bob's home lists his recents, by filter, each row a peek or a link", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await recentsWorld(api, testInfo);
  const { alice, bob, slug, web, app, old, fix, note } = w;
  const gone = await createIssue(api, alice.token, web.id, { name: "Gone" });
  const visits = [visitOf("issue", note), visitOf("project", app), visitOf("issue", gone)];
  const { webLink, fixLink, appLink, noteLink, page, watch, recorded } =
    await test.step("His visits, Note's first, Web's last, recorded through the API one after another; then Gone deleted", async () => {
      await [...visits, visitOf("issue", fix), visitOf("project", web)].reduce(async (before, body) => {
        await before;
        await recordVisit(api, bob.token, body);
      }, Promise.resolve());
      expect(await issueDeleted(api, alice.token, gone.id)).toEqual({ status: 204 });
      const [webLink, fixLink, appLink, noteLink] = [
        issuesPath(slug, web.id),
        browsePath(slug, web, fix),
        issuesPath(slug, app.id),
        browsePath(slug, old, note),
      ];
      const page = await signedInPage(bob.tokens);
      const watch = await watchPage(page);
      const recorded = recordApi(page);
      await page.goto(`/${slug}`);
      await expect.poll(() => recentLinks(page)).toEqual([webLink, fixLink, appLink, noteLink]);
      await expect(recents(page).getByRole("heading", { level: 3, name: "Recents", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
      await expect(recentsFilter(page, "All")).toBeVisible();
      await expect(recentLink(page, fixLink)).toHaveAccessibleName(new RegExp(`^WEB-${fix.sequence_id} Fix .+ ago$`));
      await expect(recentLink(page, webLink)).toHaveAccessibleName(/^WEB Web .+ ago$/);
      await expect.poll(() => rowImages(page, fixLink)).toEqual(["State: Backlog", "Priority: None"]);
      await expect.poll(() => rowImages(page, noteLink)).toEqual(["State: Backlog", "Priority: None"]);
      return { webLink, fixLink, appLink, noteLink, page, watch, recorded };
    });
  await test.step("Old held by then, by the home's one read of his archived projects", async () => {
    // (the projects page's key: M8 P5 spec §2.9).
    const archived = `GET /api/v0/workspaces/${slug}/projects?archived=true`;
    const archivedReads = recorded().requests.filter((request) => request === archived);
    expect(archivedReads, "the home's read of his archived projects, once").toEqual([archived]);
  });
  await test.step("Each filter reads by its own query; back to All, read again", async () => {
    expect((await chooseRecents(page, slug, "All", "Work items")).status()).toBe(200);
    await expect.poll(() => recentLinks(page)).toEqual([fixLink, noteLink]);
    expect((await chooseRecents(page, slug, "Work items", "Projects")).status()).toBe(200);
    await expect.poll(() => recentLinks(page)).toEqual([webLink, appLink]);
    expect((await chooseRecents(page, slug, "Projects", "All")).status()).toBe(200);
    await expect.poll(() => recentLinks(page)).toEqual([webLink, fixLink, appLink, noteLink]);
    await readsSettled(recorded);
    const read = `GET ${recentsPath(slug)}`;
    const reads = [read, read, `${read}?entity_type=issue`, `${read}?entity_type=project`];
    expect(recentsReads(recorded().requests, slug)).toEqual(reads);
    expect(
      watch.apiRequests.filter((request) => !request.startsWith("GET ")),
      "what the home wrote"
    ).toEqual(["POST /api/v0/auth/refresh"]);
  });

  await test.step("Fix's row: Web his, not archived: the home's peek, Web's labels read for it", async () => {
    // The home stays, no visit.
    await recentLink(page, fixLink).getByText("Fix", { exact: true }).click();
    await expect(issueTitle(peekView(page))).toHaveValue("Fix");
    await expectArrival(page, `/${slug}`);
    await expect.poll(() => recorded().requests).toContain(`GET /api/v0/projects/${web.id}/labels`);
    await closePeekButton(page).click();
    await expect(closePeekButton(page)).toHaveCount(0);
    expect(visitsSent(watch)).toBe(0);
  });

  await test.step("Old held since the home read his archived projects: Note's row follows its link, no peek", async () => {
    await expect.poll(() => recentLinks(page)).toEqual([webLink, fixLink, appLink, noteLink]);
    const noted = await answerTo(page, "POST", visitPath, () =>
      recentLink(page, noteLink).getByText("Note", { exact: true }).click()
    );
    expect(noted.status()).toBe(204);
    await expectArrival(page, noteLink);
    expect(await shownWithin(closePeekButton(page)), "a peek at Note").toBe(false);
  });
  await test.step("Back home, Note leads; App's row follows its link, App entered; back home, App leads: one row each", async () => {
    await page.goBack();
    await expect.poll(() => recentLinks(page)).toEqual([noteLink, webLink, fixLink, appLink]);
    const entered = await answerTo(page, "POST", visitPath, () =>
      recentLink(page, appLink).getByText("App", { exact: true }).click()
    );
    expect(entered.status()).toBe(204);
    await expectArrival(page, appLink);
    await page.goBack();
    await expect.poll(() => recentLinks(page)).toEqual([appLink, noteLink, webLink, fixLink]);
    expect(await storedVisits(db, bob.id, w.acme.id)).toEqual([
      ...visits.slice(0, 2),
      visitOf("issue", fix),
      visitOf("project", web),
    ]);
  });

  await test.step("Ctrl/⌘ and the middle button on Fix's row, its link, are the browser's", async () => {
    // Their defaults, Fix's page in a tab of its own, not kept from it; here no peek, no move.
    const fixName = recentLink(page, fixLink).getByText("Fix", { exact: true });
    expect(await clickPrevented(page, fixName, "modifier"), "Ctrl/⌘'s default kept from the browser").toBe(false);
    expect(await clickPrevented(page, fixName, "middle"), "the middle button's kept from the browser").toBe(false);
    expect(await shownWithin(closePeekButton(page)), "a peek at Fix").toBe(false);
    await expectArrival(page, `/${slug}`);
    expect(visitsSent(watch)).toBe(2);
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
});

// Gus, Acme's guest, has his Recents on its home; Beta, his own, opened from the workspace menu, its projects never
// read, reads his recents there once: none, and each filter says so in its own words, by its own query.
test("H17 (page): gus, a guest, has his recents on the home", async ({ api, signedInPage }, testInfo) => {
  const { gus, slug, web } = await favoritesWorld(api, testInfo);
  const betaSlug = slugFor(testInfo, "beta");
  const [beta] = await Promise.all([
    createWorkspace(api, gus.token, { name: "Beta", slug: betaSlug }),
    tourTaken(api, gus.token),
  ]);
  await recordVisit(api, gus.token, visitOf("project", web));

  const page = await signedInPage(gus.tokens);
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  await page.goto(`/${slug}`);
  await expect.poll(() => recentLinks(page)).toEqual([issuesPath(slug, web.id)]);
  await readsSettled(recorded);
  const switched = await switchWorkspace(page, beta.id);
  expect([switched.answer.status(), switched.body]).toEqual([200, { last_workspace_id: beta.id }]);
  await expectArrival(page, `/${betaSlug}`);
  await expect(recents(page).getByText(emptyRecents.All, { exact: true })).toBeVisible();
  await readsSettled(recorded);
  const read = `GET ${recentsPath(betaSlug)}`;
  expect(recentsReads(recorded().requests, betaSlug), "Beta's home read once (re-98 m5)").toEqual([read]);
  expect((await chooseRecents(page, betaSlug, "All", "Work items")).status()).toBe(200);
  await expect(recents(page).getByText(emptyRecents["Work items"], { exact: true })).toBeVisible();
  expect((await chooseRecents(page, betaSlug, "Work items", "Projects")).status()).toBe(200);
  await expect(recents(page).getByText(emptyRecents.Projects, { exact: true })).toBeVisible();
  await readsSettled(recorded);
  const reads = [read, `${read}?entity_type=issue`, `${read}?entity_type=project`];
  expect(recentsReads(recorded().requests, betaSlug)).toEqual(reads);
  expect(recentsReads(recorded().requests, slug)).toEqual([`GET ${recentsPath(slug)}`]);
  expect(
    watch.apiRequests.filter((request) => !request.startsWith("GET ")),
    "what the homes wrote"
  ).toEqual(["POST /api/v0/auth/refresh", "PATCH /api/v0/me/profile"]);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});
