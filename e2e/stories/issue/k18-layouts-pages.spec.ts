/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Page } from "@playwright/test";

import { readProjectPreferences } from "../../fixtures/api";
import { login } from "../../fixtures/auth";
import { expectQuietConsole, requestsElsewhere, watchPage, type PageWatch } from "../../fixtures/browser";
import { recordApi } from "../../fixtures/cycle-pages";
import type { Database } from "../../fixtures/db";
import { shownWithin } from "../../fixtures/dialogs";
import { displayPanel } from "../../fixtures/issue-filters-page";
import {
  expectListOrder,
  issueListProject,
  saveListPreferences,
  type ListProject,
} from "../../fixtures/issue-list-page";
import { createIssue } from "../../fixtures/issues";
import { listGroup } from "../../fixtures/locators/issue-list";
import { displayButton, groupByToggle } from "../../fixtures/locators/list-controls";
import { answerTo } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { readsSettled } from "../../fixtures/workspace-view-pages";

// K18, correctness and safety (M8 design 2 K18; M8 P5 spec §2.13, §2.14 item 3; M6-14): a grouping nerve keeps that the
// layouts have no columns for (target_date, which only the API saves) draws no group and never throws: the list, the
// board and the board's sub-groups by it, each saved through the API (i3-list-groups.spec.ts's saveListPreferences), show
// neither the layout's "Something went wrong" nor log "A region of the page crashed"; another grouping chosen in the display
// panel brings the groups back, and nerve keeps it. Each property is a soft assertion (K11's precedent), so that a run
// names every sentence that fails.

/** The grouping and sub-grouping of the list of seed's project that nerve keeps for its member. */
async function groupingKept(db: Database, seed: ListProject) {
  const [row] = await db.query<{ group_by: string | null; sub_group_by: string | null }>(
    `SELECT display_filters->>'group_by' AS group_by, display_filters->>'sub_group_by' AS sub_group_by
       FROM project_user_properties WHERE project_id = $1 AND user_id = $2`,
    [seed.project.id, seed.member.id]
  );
  return row;
}

/**
 * Loads the list's page anew, the reads of the page before answered (recorded's: a load cancels the reads still out,
 * which the engines report, or never end), and once it answers its read of the work items grouped by groupBy (the
 * page's last), checks that its layout shows no "Something went wrong" (the layout's error boundary) and logged no
 * "A region of the page crashed": what of shows.
 */
async function drawnWithout(
  page: Page,
  { watch, recorded }: { watch: PageWatch; recorded: ReturnType<typeof recordApi> },
  seed: ListProject,
  groupBy: string,
  of: string
) {
  await readsSettled(recorded);
  const read = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === `/api/v0/projects/${seed.project.id}/issues` && url.searchParams.get("group_by") === groupBy
    );
  });
  await page.goto(seed.path);
  expect.soft((await read).status(), `${of}: the work items read`).toBe(200);
  await expect(displayButton(page)).toBeVisible();
  expect
    .soft(await shownWithin(page.getByText("Something went wrong", { exact: true })), `${of}: Something went wrong`)
    .toBe(false);
  expect
    .soft(
      watch.consoleErrors.filter((error) => error.includes("A region of the page crashed")),
      `${of}: A region of the page crashed`
    )
    .toEqual([]);
}

// Web's list, its board and its board's sub-groups, each saved through the API grouped by target date, draw without
// Something went wrong and log no crash of a region; States chosen in the display panel's Group by brings the groups
// back, Fix in Backlog, and nerve keeps it.
test("K18 (page): layouts grouped by target date draw without crashing", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const seed = await issueListProject(api, testInfo);
  const fix = await createIssue(api, seed.member.token, seed.project.id, { name: "Fix" });
  const { display_filters } = await readProjectPreferences(api, seed.member.token, seed.project.id);
  const grouped = (
    layout: "list" | "kanban",
    group_by: "target_date" | "priority",
    sub_group_by: "target_date" | null = null
  ) => saveListPreferences(api, seed, { display_filters: { ...display_filters, layout, group_by, sub_group_by } });

  // The board by target date; its sub-groups by target date; the list by target date: each drawn, none crashed.
  const page = await signedInPage(await login(api, seed.member.email));
  const watch = await watchPage(page);
  const recorded = recordApi(page);
  await grouped("kanban", "target_date");
  await drawnWithout(page, { watch, recorded }, seed, "target_date", "the board by target date");
  await grouped("kanban", "priority", "target_date");
  await drawnWithout(page, { watch, recorded }, seed, "priority", "the board's sub-groups by target date");
  await grouped("list", "target_date");
  await drawnWithout(page, { watch, recorded }, seed, "target_date", "the list by target date");

  // States chosen in the display panel: the groups back, Fix in Backlog; nerve keeps it.
  const panel = await displayPanel(page);
  const groupBy = groupByToggle(panel);
  if ((await groupBy.getAttribute("aria-expanded")) !== "true") await groupBy.click();
  const chosen = await answerTo(page, "PATCH", `/api/v0/me/projects/${seed.project.id}/preferences`, () =>
    groupBy.locator("../..").getByRole("button", { name: "States", exact: true }).click()
  );
  expect.soft(chosen.status(), "States chosen: nerve's answer").toBe(200);
  await page.keyboard.press("Escape");
  await expectListOrder(listGroup(page, "Backlog"), [fix.id]);
  expect.soft(await groupingKept(db, seed), "States chosen: nerve keeps it").toEqual({
    group_by: "state_id",
    sub_group_by: null,
  });

  expect.soft(watch.apiFailures, "the failed API requests").toEqual([]);
  expect.soft([watch.oldApiRequests, watch.pageErrors], "old API requests, uncaught errors").toEqual([[], []]);
  expect.soft(requestsElsewhere(page, watch), "the page's requests to another origin").toEqual([]);
  expect.soft(watch.cspViolations, "the CSP violations").toEqual([]);
  await expectQuietConsole(page, watch);
});
