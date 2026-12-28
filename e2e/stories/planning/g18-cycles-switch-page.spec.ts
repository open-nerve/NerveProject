/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// G18's page version; g18-cycles-switch.spec.ts is its API version. Both read Web's cycles with expectCycles: nothing
// written while they are off, all there once on again (M8 P6 spec §2.9, R7). Off, a cycle's page still reads the cycle
// and shows it in its sidebar, and where its work items would be it says that the cycles are off, reading none: M6's
// way, which G15's page version checks on a cycle's page loaded again (g15-cycle-list-page.spec.ts), not a difference
// between the page and the API. This version adds the admin's switch on Web's features page, off and on again; the
// cycle read and shown, with nothing offered to change; and, on again, Sprint's page listing its work item. A write is
// refused alike: on mem's list loaded while they were on, his rename of Sprint once they are off gets nerve's 409
// planning.cycles_disabled, which the page says, and expectCycles reads nothing written (M8 P6 whole-branch review I6).
import type { Page } from "@playwright/test";

import { expectCycles, type CycleRow } from "../../fixtures/assert/planning";
import { login } from "../../fixtures/auth";
import { expectQuietConsole, failedLoads, type PageWatch, requestsElsewhere, watchPage } from "../../fixtures/browser";
import { chooseFromMenu, cyclesPath, itemMenu, menuEntries } from "../../fixtures/cycle-pages";
import { closedWithin, modalDialog, shownWithin } from "../../fixtures/dialogs";
import { expectListPageQuiet } from "../../fixtures/issue-list-page";
import { cancelButton } from "../../fixtures/locators/controls";
import { titleField } from "../../fixtures/locators/issue-dialog";
import { addIssueButton } from "../../fixtures/locators/issue-list";
import { anotherBrowser, seenBy } from "../../fixtures/people";
import { cycleListWorld, loadedAnew, shownItems, workItemLayoutButton } from "../../fixtures/planning-list-pages";
import { answerTo, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { toast } from "../../fixtures/toasts";

/** What page asked of another origin, and what its CSP blocked, as watch saw them: nothing (M8 P4 spec §2.9). */
function nothingElsewhere(page: Page, watch: PageWatch): void {
  expect
    .soft([requestsElsewhere(page, watch), watch.cspViolations], "requests to another origin, CSP violations")
    .toEqual([[], []]);
}

test("G18 (page): the admin turns Web's cycles off and on on its features page, and the pages follow", async ({
  api,
  baseURL,
  browser,
  browserName,
  db,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  const { admin, mem, web } = w;
  const sprint = await w.cycle("Sprint");
  await w.item("Fix the login", { cycle_id: sprint.id });
  const cycles: CycleRow[] = [
    {
      name: "Sprint",
      description: "",
      start: null,
      end: null,
      sort_order: 65535,
      archived: false,
      deleted: false,
      owner: admin.email,
      by: admin.email,
    },
  ];
  await expectCycles(db, web.id, cycles);
  const [list, sprintPath] = [cyclesPath(w.slug, web.id), w.path(sprint.id)];
  const listRead = `GET /api/v0/projects/${web.id}/cycles`;

  await test.step("mem's list of Web's cycles, on: Sprint", async () => {
    await seenBy(browser, baseURL ?? "", api, mem.email, list, async (other, seen) => {
      await expect(itemMenu(other, "Sprint")).toBeVisible();
      nothingElsewhere(other, seen);
    });
  });

  const { stale, staleWatch } = await test.step("mem's list again, in another browser of his", async () => {
    // Loaded while they are on and left open across the switch.
    const stale = await anotherBrowser(browser, baseURL ?? "", await login(api, mem.email));
    const staleWatch = await watchPage(stale.page);
    await stale.page.goto(list);
    await expect(itemMenu(stale.page, "Sprint")).toBeVisible();
    return { stale, staleWatch };
  });

  const { features, featuresWatch, turn } =
    await test.step("The admin's switch, on Web's features page in his browser", async () => {
      // It sends the cycles' switch alone, and shows nerve's.
      const features = await anotherBrowser(browser, baseURL ?? "", await login(api, admin.email));
      const featuresWatch = await watchPage(features.page);
      await features.page.goto(`/${w.slug}/settings/projects/${web.id}/features/cycles`);
      const toggle = features.page.getByRole("switch", { name: "Enable cycles", exact: true });
      const turn = async (on: boolean) => {
        await expect(toggle).toBeChecked({ checked: !on });
        const turned = await sentTo(features.page, "PATCH", `/api/v0/projects/${web.id}`, () => toggle.click());
        expect([turned.answer.status(), turned.body], `Web's cycles turned ${on ? "on" : "off"}`).toEqual([
          200,
          { cycle_view: on },
        ]);
        await expect(toggle).toBeChecked({ checked: on });
      };
      await turn(false);
      return { features, featuresWatch, turn };
    });

  await test.step("Off, on the list mem loaded while they were on: he renames Sprint by its dialog. nerve refuses it, cycles off", async () => {
    // The page says so and no success, keeps the dialog and his name until he cancels it, and lists Sprint as it
    // was; nothing is written.
    await chooseFromMenu(stale.page, "Sprint", "Edit");
    const dialog = modalDialog(stale.page);
    await expect(dialog).toHaveAccessibleName("Update cycle");
    const title = titleField(dialog);
    await title.fill("Renamed");
    const rename = await answerTo(stale.page, "PATCH", `/api/v0/cycles/${sprint.id}`, () =>
      dialog.getByRole("button", { name: "Update cycle", exact: true }).click()
    );
    const { code } = (await rename.json()) as { code?: string };
    expect
      .soft([rename.status(), code], "nerve's answer to mem's rename of Sprint, Web's cycles off")
      .toEqual([409, "planning.cycles_disabled"]);
    await expect
      .soft(
        toast(stale.page, "Cycles are turned off in this project. Turn them on to change them."),
        "what the page says"
      )
      .toBeVisible();
    expect.soft(await shownWithin(toast(stale.page, "Cycle updated successfully.")), "a success said too").toBe(false);
    await expect.soft(title, "the dialog, kept with mem's name").toHaveValue("Renamed");
    await expectCycles(db, web.id, cycles);
    await cancelButton(dialog).click();
    expect(await closedWithin(stale.page)).toBe(true);
    expect
      .soft([await itemMenu(stale.page, "Sprint").count(), await itemMenu(stale.page, "Renamed").count()], "the list")
      .toEqual([1, 0]);
    expect
      .soft([staleWatch.apiFailures, staleWatch.oldApiRequests, staleWatch.pageErrors], "on mem's list loaded before")
      .toEqual([[`409 PATCH /api/v0/cycles/${sprint.id}`], [], []]);
    nothingElsewhere(stale.page, staleWatch);
    await expectQuietConsole(stale.page, staleWatch, { errors: failedLoads(browserName, 409) });
    await stale.close();
  });

  await test.step("Off: mem's list, loaded again, says so, and neither reads nor shows Web's cycles", async () => {
    await seenBy(browser, baseURL ?? "", api, mem.email, list, async (other, seen) => {
      await expect(other.getByText("Cycles is not enabled for this project.", { exact: true })).toBeVisible();
      expect
        .soft([seen.apiRequests.filter((request) => request === listRead), await itemMenu(other, "Sprint").count()])
        .toEqual([[], 0]);
      nothingElsewhere(other, seen);
    });
  });

  const { page, watch } =
    await test.step("Sprint's page, opened by its address: nerve reads Sprint and the page shows it in its sidebar", async () => {
      // Where its work items would be, it says that Web's cycles are off, and it neither reads nor lists them.
      const page = await signedInPage(mem.tokens);
      const watch = await watchPage(page);
      const read = await answerTo(page, "GET", `/api/v0/cycles/${sprint.id}`, async () => {
        await page.goto(sprintPath);
      });
      expect.soft(read.status(), "nerve's answer to the page's read of Sprint").toBe(200);
      await expect(page.getByRole("heading", { name: "Sprint", exact: true })).toBeVisible();
      await expect
        .soft(
          page.getByText("Cycles is not enabled for this project.", { exact: true }),
          "where Sprint's work items would be"
        )
        .toBeVisible();
      expect
        .soft(
          [
            await shownItems(page),
            watch.apiRequests.filter(
              (request) => request.endsWith(`/projects/${web.id}/issues`) || request.includes("/me/cycles/")
            ),
          ],
          "Sprint's work items shown, and the page's reads of them and of its preferences"
        )
        .toEqual([[], []]);
      return { page, watch };
    });
  await test.step("It offers no change", async () => {
    // Sprint's days are disabled, its menu holds its reads alone, no new work item, no layout.
    await expect.soft(page.getByRole("button", { name: "Date range", exact: true }), "Sprint's days").toBeDisabled();
    expect
      .soft(
        [
          await menuEntries(page, "Sprint"),
          await addIssueButton(page).count(),
          await workItemLayoutButton(page, "List").count(),
        ],
        "what Sprint's page offers to change, Web's cycles off"
      )
      .toEqual([["Open in new tab", "Copy link"], 0, 0]);
    await expectListPageQuiet(page, watch);
    await expectCycles(db, web.id, cycles);
  });

  await test.step("On again: Sprint's page, loaded again, lists Fix the login and offers its changes", async () => {
    // Web's cycles are as they were.
    await turn(true);
    await loadedAnew(browser, baseURL ?? "", api, mem, sprintPath, async (again) => {
      await expect.soft
        .poll(() => shownItems(again), { message: "Sprint's work items, Web's cycles on again" })
        .toEqual(["Fix the login"]);
      await expect.soft(addIssueButton(again), "a new work item").toBeVisible();
      expect
        .soft(await menuEntries(again, "Sprint"), "Sprint's menu, on again")
        .toEqual(["Edit", "Open in new tab", "Copy link", "Archive (disabled)"]);
    });
    await expectCycles(db, web.id, cycles);
    expect
      .soft([featuresWatch.apiFailures, featuresWatch.oldApiRequests, featuresWatch.pageErrors], "on the features page")
      .toEqual([[], [], []]);
    nothingElsewhere(features.page, featuresWatch);
    await expectQuietConsole(features.page, featuresWatch);
    await features.close();
  });
});
