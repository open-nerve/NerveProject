import type { Locator, Page } from "@playwright/test";

import { issueFields } from "../../fixtures/assert/issue";
import { storedRows } from "../../fixtures/assert/stored";
import { expectOutlinesWhole } from "../../fixtures/browser";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject } from "../../fixtures/issue-list-page";
import { type Issue, createIssue } from "../../fixtures/issues";
import { tabKey } from "../../fixtures/keys";
import { cancelButton, datesButton } from "../../fixtures/locators/controls";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { peekView } from "../../fixtures/locators/issue-peek";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// A work item's dates in a time zone behind UTC, for those of its sub-items and in the first centuries.

test.describe("New York date boundaries", () => {
  test.use({ timezoneId: "America/New_York" });
  test("C12 (review): relative and custom child dates retain local inclusive boundaries and single-date freedom", async ({
    api,
    page,
  }, info) => {
    await page.clock.setFixedTime(new Date("2026-10-30T12:00:00-04:00"));
    const seed = await issueListProject(api, info);
    const parent = await createIssue(api, seed.member.token, seed.project.id, { name: "Local date parent" });
    const children: Issue[] = [];
    for (const date of ["2026-11-05", "2026-11-06", "2026-11-07", "2026-12-15", "2026-12-16"])
      children.push(
        await createIssue(api, seed.member.token, seed.project.id, {
          name: `Due ${date}`,
          parent_id: parent.id,
          target_date: date,
        })
      );
    const watch = await openIssueDetail(page, seed, parent);
    const filters = page.getByRole("button", { name: "Filters", exact: true }).first();
    await expect(issueRow(page, children[0]!.id)).toBeVisible();
    await filters.click();
    await page.getByText("1 week from now", { exact: true }).last().click();
    await page.keyboard.press("Escape");
    await expect(issueRow(page, children[0]!.id)).toHaveCount(0);
    await expect(issueRow(page, children[1]!.id)).toBeVisible();
    await expect(issueRow(page, children[2]!.id)).toBeVisible();
    await filters.click();
    await page.getByText("1 week from now", { exact: true }).last().click();
    await page.getByText("Custom", { exact: true }).last().click();
    const modal = page.getByRole("dialog", { name: "Due date", exact: true });
    await modal.locator("select.rdp-months_dropdown").first().selectOption("11");
    const day = modal.locator('[data-day="2026-12-15"] button').first();
    await expect(day).toBeDisabled();
    await modal.getByRole("button", { name: "Due date range", exact: true }).click();
    await page.getByRole("option", { name: "Due date before", exact: true }).click();
    await expect(day).toBeEnabled();
    await day.click();
    await modal.getByRole("button", { name: "Apply", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(issueRow(page, children[3]!.id)).toBeVisible();
    await expect(issueRow(page, children[4]!.id)).toHaveCount(0);
    // Remove the custom before condition, then choose the corresponding after boundary.
    await filters.click();
    await page.getByText("Custom", { exact: true }).last().click();
    await page.getByText("Custom", { exact: true }).last().click();
    await modal.getByRole("button", { name: "Due date range", exact: true }).click();
    await page.getByRole("option", { name: "Due date after", exact: true }).click();
    await modal.locator("select.rdp-months_dropdown").selectOption("11");
    await expect(day).toBeEnabled();
    await day.click();
    await modal.getByRole("button", { name: "Apply", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(issueRow(page, children[2]!.id)).toHaveCount(0);
    await expect(issueRow(page, children[3]!.id)).toBeVisible();
    await expect(issueRow(page, children[4]!.id)).toBeVisible();
    await page.clock.setFixedTime(new Date("2026-11-02T12:00:00-05:00"));
    await filters.click();
    await page.getByText("Custom", { exact: true }).last().click();
    await page.getByText("Custom", { exact: true }).last().click();
    await expect(modal.locator('[data-day="2026-11-02"]')).toHaveAttribute("data-selected", "true");
    await cancelButton(modal).click();
    await expectListPageQuiet(page, watch);
  });

  for (const date of ["0001-01-01", "0099-12-31"]) {
    test(`C12 (review): an early-year date ${date} survives another field save and can be cleared without a 1900-year offset`, async ({
      api,
      db,
      page,
    }, info) => {
      const seed = await issueListProject(api, info);
      const issue = await createIssue(api, seed.member.token, seed.project.id, {
        name: "Early date",
        target_date: date,
      });
      const watch = await openIssueDetail(page, seed, issue);
      const property = page.getByText("Due date", { exact: true }).locator("../..");
      const control = datesButton(property, "Add due date");
      await expect(control).toContainText(date.startsWith("0001") ? "0001" : "0099");
      // The shared calendar deliberately offers only +/-30 years. Preserve an API-supplied
      // historic date while editing another field; do not pretend its calendar can choose year 1.
      const title = issueTitle(page);
      await expect(page.getByText("created the work item.")).toBeVisible();
      // Saving refreshes both collaboration collections. Observe those reads before the
      // write, then consume their bodies before reloading this document.
      const refreshed = ["activities", "comments"].map((collection) =>
        page.waitForResponse(
          (response) =>
            response.request().method() === "GET" &&
            new URL(response.url()).pathname === `/api/v0/issues/${issue.id}/${collection}`
        )
      );
      expect(
        (await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () => title.fill("Early date retained"))).status()
      ).toBe(200);
      await Promise.all(
        refreshed.map(async (answer) => {
          const response = await answer;
          expect(response.status()).toBe(200);
          expect(await response.finished()).toBeNull();
        })
      );
      expect(await storedRows(db, "issues", { id: issue.id }, "target_date")).toEqual([{ target_date: date }]);
      await page.reload();
      await expect(title).toHaveValue("Early date retained");
      await expect(control).toContainText(date.startsWith("0001") ? "0001" : "0099");
      await property.hover();
      expect(
        (
          await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () =>
            property.getByRole("button", { name: "Clear date: Add due date", exact: true }).click()
          )
        ).status()
      ).toBe(200);
      expect(await storedRows(db, "issues", { id: issue.id }, "target_date")).toEqual([{ target_date: null }]);
      await expectListPageQuiet(page, watch);
    });
  }
});

/**
 * Clears the dates of label in within from the keyboard alone: their Clear, out of sight beside them however far within
 * has scrolled, shows as Tab comes to it, with its focus outline.
 */
async function clearsFromTheKeyboard(page: Page, within: Locator, label: string, key: string): Promise<void> {
  const days = datesButton(within, label);
  const clear = within.getByRole("button", { name: `Clear date: ${label}`, exact: true });
  await days.focus();
  const shown = (await days.boundingBox())!;
  const hidden = (await clear.boundingBox())!;
  expect(hidden.width).toBe(1);
  expect(hidden.y).toBeGreaterThan(shown.y);
  expect(hidden.y).toBeLessThan(shown.y + shown.height);
  await page.keyboard.press(key);
  await expect(clear).toBeFocused();
  expect((await clear.boundingBox())!.width).toBeGreaterThan(10);
  await expectOutlinesWhole(page, key, clear);
  await page.keyboard.press("Enter");
  await expect(clear).toHaveCount(0);
  await expect(days).toBeFocused();
}

test("I2 (page): the keyboard alone clears a work item's dates, in its detail and in its peek", async ({
  api,
  browserName,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Dated",
    start_date: "2026-11-05",
    target_date: "2026-11-20",
  });
  const stored = async () => (await issueFields(db, issue.id)).map((row) => [row.start_date, row.target_date]);
  const key = tabKey(browserName);
  await page.setViewportSize({ width: 1280, height: 300 });
  const watch = await openIssueDetail(page, seed, issue);
  await clearsFromTheKeyboard(page, page.getByRole("main"), "Add due date", key);
  await expect.poll(stored).toEqual([["2026-11-05", null]]);
  await page.goto(seed.path);
  await issueRow(page, issue.id).click();
  await clearsFromTheKeyboard(page, peekView(page), "Add start date", key);
  await expect.poll(stored).toEqual([[null, null]]);
  await expectListPageQuiet(page, watch);
});
