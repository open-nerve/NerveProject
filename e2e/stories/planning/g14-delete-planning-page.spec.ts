/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// G14's page version; g14-delete-planning.spec.ts is its API version. Both read the rows of a deleted cycle's work
// item with expectCycleRows, and its activity with expectPlanningActivity (M8 P6 spec §2.9, R7). Deleting a cycle on
// the page is G3's (g3-change-cycle-page.spec.ts); what this version adds is what the deletion leaves in the database.
// The modules' half of G14 is the API version's alone: G13's page version reads a deleted module's own row only. As in
// the API version, the admin deletes mem's Sprint: its work item's adder and its deleter differ, so the rows say whom
// by (M8 P6 whole-branch review M6).
import { cycleMoments } from "../../fixtures/assert/planning";
import {
  cycleJoined,
  cycleLeft,
  expectCycleRows,
  expectPlanningActivity,
  lastWrite,
  wrote,
} from "../../fixtures/assert/issue-planning";
import { watchPage } from "../../fixtures/browser";
import { chooseFromMenu, cyclesPath, itemMenu } from "../../fixtures/cycle-pages";
import { createCycle } from "../../fixtures/cycles";
import { closedWithin, modalDialog } from "../../fixtures/dialogs";
import { expectListPageQuiet } from "../../fixtures/issue-list-page";
import { createIssue } from "../../fixtures/issues";
import { deleteButton } from "../../fixtures/locators/controls";
import { cycleListWorld } from "../../fixtures/planning-list-pages";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { toast } from "../../fixtures/toasts";

// The admin deletes Sprint, mem's, by its row's menu on Web's cycles list: Fix the login, mem's in it, is still there,
// taken out of Sprint at its deletion's moment by the admin, with a row of activity his then, and changed last by that
// deletion, while Plan, in Next, is left as it is.
test("G14 (page): deleting a cycle and a module leaves their work items", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const { admin, mem, web } = w;
  // mem makes Sprint and Fix the login in it, with the token of his sign-in; the admin Next and Plan in it.
  const memToken = mem.tokens.access_token;
  const sprint = await createCycle(api, memToken, web.id, { name: "Sprint" });
  const next = await w.cycle("Next");
  const fix = await createIssue(api, memToken, web.id, { name: "Fix the login", cycle_id: sprint.id });
  const plan = await w.item("Plan", { cycle_id: next.id });
  const [fixMade, planMade] = [await lastWrite(db, fix.id), await lastWrite(db, plan.id)];
  const fixActivity = wrote(mem.email, fixMade.at, cycleJoined("Sprint"));
  await expectPlanningActivity(db, fix.id, fixActivity);

  // On Web's list in the admin's browser, Sprint's row's menu deletes it by its dialog: nerve deletes it, the page says
  // so and lists Next alone.
  const page = await signedInPage(admin.tokens);
  const watch = await watchPage(page);
  await page.goto(cyclesPath(w.slug, web.id));
  await expect(itemMenu(page, "Next")).toBeVisible();
  await chooseFromMenu(page, "Sprint", "Delete");
  const dialog = modalDialog(page);
  await expect(dialog).toHaveAccessibleName("Delete cycle");
  const deleted = await answerTo(page, "DELETE", `/api/v0/cycles/${sprint.id}`, () => deleteButton(dialog).click());
  expect(deleted.status(), "nerve's answer to Sprint's deletion").toBe(204);
  expect(await closedWithin(page)).toBe(true);
  await expect(toast(page, "Cycle deleted successfully.")).toBeVisible();
  await expect(itemMenu(page, "Sprint")).toHaveCount(0);
  await expect(itemMenu(page, "Next")).toBeVisible();

  // Fix the login is taken out of Sprint at its deletion's moment, by the admin, not by mem who put it there, with a row
  // of activity the admin's then; he changed it last, then, and it is not deleted. Plan's row of Next and its last write
  // are as they were.
  const sprintDeleted = (await cycleMoments(db, web.id))["Sprint"] ?? "";
  await expectCycleRows(db, fix.id, [
    { target: "Sprint", added: fixMade.at, removed: sprintDeleted, adder: mem.email, by: admin.email },
  ]);
  await expectPlanningActivity(db, fix.id, [...fixActivity, ...wrote(admin.email, sprintDeleted, cycleLeft("Sprint"))]);
  expect
    .soft(await lastWrite(db, fix.id), "Fix the login's last write")
    .toEqual({ at: sprintDeleted, by: admin.email, deleted: null });
  await expectCycleRows(db, plan.id, [
    { target: "Next", added: planMade.at, removed: null, adder: admin.email, by: admin.email },
  ]);
  expect.soft(await lastWrite(db, plan.id), "Plan's last write").toEqual(planMade);
  await expectListPageQuiet(page, watch);
});
