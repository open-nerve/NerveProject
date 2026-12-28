import { devices, type Locator, type Page, type TestInfo } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { type Api, readProjectPreferences } from "../../fixtures/api";
import { browserDay } from "../../fixtures/days";
import { expandBelowDescription, openIssueDetail } from "../../fixtures/issue-detail-page";
import {
  expectListPageQuiet,
  issueListProject,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { createIssue, createIssueRelations } from "../../fixtures/issues";
import { createIssueLink } from "../../fixtures/links";
import { descriptionEditor, issueTitle } from "../../fixtures/locators/issue-detail";
import { tabKey } from "../../fixtures/keys";
import { issueLink, issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { expect, test } from "../../fixtures/test";

// The link of a row and of a card: it holds the name alone and takes the presses of all of the row, whose controls lie
// beside it. That no control is in a link, here as on every other page, the stories' contexts watch (watchForFaults).

/** A project of two work items, the first with a sub-work item, a link and the second related to it. */
async function rowsProject(api: Api, page: Page, info: TestInfo) {
  const seed = await issueListProject(api, info);
  const { token } = seed.member;
  const today = await browserDay(page, 0);
  const first = await createIssue(api, token, seed.project.id, { name: "First row", target_date: today });
  const second = await createIssue(api, token, seed.project.id, { name: "Second row", target_date: today });
  const child = await createIssue(api, token, seed.project.id, { name: "Child row", parent_id: first.id });
  await createIssueLink(api, token, first.id, { url: "http://169.254.169.254/first" });
  await createIssueRelations(api, token, first.id, { relation_type: "relates_to", issue_ids: [second.id] });
  const show = async (layout: string, order_by: string = "sort_order") => {
    const { display_filters, display_properties } = await readProjectPreferences(api, token, seed.project.id);
    const calendar = { layout: "month", show_weekends: true };
    await saveListPreferences(api, seed, {
      filters: {},
      display_filters: { ...display_filters, layout, order_by, calendar, sub_issue: false } as typeof display_filters,
      display_properties: { ...display_properties, key: true, link: true, sub_issue_count: true },
    });
  };
  const address = (issue: { sequence_id: number }) => `/${seed.slug}/browse/WEB-${issue.sequence_id}`;
  return { ...seed, first, second, child, show, address };
}

/** Presses the middle of what is shown, whatever lies over it, as a person who sees it there does. */
async function pressOver(
  page: Page,
  shown: Locator,
  { button, key }: { button?: "right" | "middle"; key?: "ControlOrMeta" } = {}
) {
  const box = (await shown.boundingBox())!;
  if (key) await page.keyboard.down(key);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button });
  if (key) await page.keyboard.up(key);
}
/**
 * The path that act asks the browser to open in another tab: by a click on a link that the page leaves to it, or by
 * window.open. None is opened, alike in every engine (clickPrevented says why).
 */
async function tabAsked(page: Page, act: () => Promise<void>) {
  const asked = await page.evaluateHandle(() => {
    const seen: { paths: string[]; ended: () => void } = { paths: [], ended: () => {} };
    const note = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link && !event.defaultPrevented) seen.paths.push(link.pathname);
      event.preventDefault();
    };
    const { open } = window;
    window.open = (address) => {
      seen.paths.push(new URL(String(address)).pathname);
      return null;
    };
    const presses = ["click", "auxclick"] as const;
    for (const press of presses) window.addEventListener(press, note);
    seen.ended = () => {
      window.open = open;
      for (const press of presses) window.removeEventListener(press, note);
    };
    return seen;
  });
  await act();
  await expect.poll(() => asked.evaluate(({ paths }) => paths.length)).toBeGreaterThan(0);
  const { paths } = await asked.evaluate((seen) => (seen.ended(), { paths: seen.paths }));
  expect(paths).toHaveLength(1);
  return paths[0];
}

/** The peek shows the work item: while it reads it, it has another Close, which goes as the read is answered. */
const expectPeek = (page: Page) => expect(issueTitle(peekView(page))).toBeVisible();

for (const layout of ["list", "kanban", "calendar", "spreadsheet"] as const) {
  test(`C3: a row of the ${layout} is a link of its name alone, which takes a press anywhere beside its controls: here, in another tab, or for its menu`, async ({
    api,
    page,
  }, info) => {
    const seed = await rowsProject(api, page, info);
    await seed.show(layout);
    const { watch } = await openIssueList(page, seed);
    // a calendar has the day's work items under it too, for a phone
    const row = issueRow(page, seed.first.id).filter({ visible: true });
    const link = issueLink(page, seed.first.id).filter({ visible: true });
    await expect(page.getByRole("link", { name: "First row", exact: true })).toHaveCount(1);
    await expect(link).toHaveAccessibleName("First row");

    // the identifier is no control, nor in the link: the press on it is the row's
    const blank = row.getByText(`WEB-${seed.first.sequence_id}`, { exact: true });
    for (const shown of [blank, row.getByText("First row", { exact: true })]) {
      await pressOver(page, shown);
      await expectPeek(page);
      await expectArrival(page, seed.path);
      await closePeekButton(page).click();
      await expect(peekView(page)).toBeEmpty();
      await expect(link).toBeFocused();
      for (const how of [{ key: "ControlOrMeta" }, { button: "middle" }] as const)
        expect(await tabAsked(page, () => pressOver(page, shown, how))).toBe(seed.address(seed.first));
      await pressOver(page, shown, { button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
    await expect(peekView(page)).toBeEmpty();

    // by the keyboard, whose ring is around the row
    await page.keyboard.press("Tab");
    await link.focus();
    expect(await link.evaluate((element) => getComputedStyle(element, "::before").outlineStyle)).toBe("auto");
    await page.keyboard.press("Enter");
    await expectPeek(page);
    await expectListPageQuiet(page, watch);
  });
}

test("C3: Tab goes from a row's link to its controls, in their order, and to the next row; a press on a control, or in what it opens, does not open the work item", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await rowsProject(api, page, info);
  /** The names of what Tab comes to from the first row's link on, as far as the second's. */
  const walked = async () => {
    await issueLink(page, seed.first.id).focus();
    const names: string[] = [];
    while (names.at(-1) !== "Second row" && names.length < 20) {
      names.push(
        await page.evaluate(() => (document.activeElement?.ariaLabel ?? document.activeElement?.textContent)!)
      );
      await page.keyboard.press(tabKey(browserName));
    }
    return names;
  };
  const controls = ["State: Backlog", "Priority: None", "Sub-work items: 1", "Options: First row"];
  for (const layout of ["list", "kanban", "spreadsheet"] as const) {
    await seed.show(layout);
    if (layout === "list") await openIssueList(page, seed);
    else await page.goto(seed.path);
    const row = issueRow(page, seed.first.id);
    await expect(row).toBeVisible();
    const names = await walked();
    expect(names[0], layout).toBe("First row");
    const at = (name: string) => names.findIndex((one) => one.startsWith(name));
    if (layout === "list") {
      expect(names[1]).toBe("Sub-work items");
      expect(controls.map(at)).toEqual(controls.map(at).toSorted((a, b) => a - b));
      expect(Math.min(...controls.map(at))).toBeGreaterThan(1);
    }
    if (layout === "kanban") expect(names[1]).toBe("Options: First row");
    if (layout === "spreadsheet")
      expect(names.slice(1, 3)).toEqual(["Sub-work items: First row", "Options: First row"]);
    if (layout === "spreadsheet") continue;

    await row.getByRole("button", { name: "Priority: None", exact: true }).click();
    await page.getByRole("option", { name: "High", exact: true }).click();
    await expect(row.getByRole("button", { name: "Priority: High", exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Priority: High", exact: true }).click();
    await page.getByRole("option", { name: "None", exact: true }).click();
    await expect(row.getByRole("button", { name: "Priority: None", exact: true })).toBeVisible();
    await expect(peekView(page)).toBeEmpty();

    // how many links it has is told as it is hovered, and is no control
    const links = row.getByText("Links", { exact: true }).locator("..");
    await links.hover();
    await expect(page.getByText("Links: 1", { exact: true })).toBeVisible();
    for (const how of [{ key: "ControlOrMeta" }, { button: "middle" }] as const)
      expect(await tabAsked(page, () => pressOver(page, links, how))).toBe(seed.address(seed.first));
    await expect(peekView(page)).toBeEmpty();
    await links.click();
    await expectPeek(page);
    await closePeekButton(page).click();
    await expect(peekView(page)).toBeEmpty();
  }
});

test("C3: a card's link that has the focus keeps it while the board has scrolled the card out of sight, where nothing else of it is drawn", async ({
  api,
  page,
}, info) => {
  const seed = await rowsProject(api, page, info);
  for (let count = 1; count <= 28; count++)
    await createIssue(api, seed.member.token, seed.project.id, { name: `Card ${count}` });
  await seed.show("kanban", "created_at");
  await openIssueList(page, seed);
  const row = issueRow(page, seed.first.id);
  const link = issueLink(page, seed.first.id);
  const drawn = row.getByRole("button", { name: "Options: First row", exact: true });
  await expect(drawn).toHaveCount(1);
  await link.focus();
  await page.getByRole("link", { name: "Card 28", exact: true }).evaluate((card) => card.scrollIntoView());
  await expect(drawn).toHaveCount(0);
  await expect(link).toBeFocused();
  await expect(link).toHaveAccessibleName("First row");
  await link.evaluate((card) => card.scrollIntoView());
  await expect(drawn).toHaveCount(1);
  await expect(link).toBeFocused();
});

test("C3: a work item's sub-work item and its related one are rows of the same kind: a link of the name, the controls beside it", async ({
  api,
  page,
}, info) => {
  const seed = await rowsProject(api, page, info);
  await openIssueDetail(page, seed, seed.first);
  await expandBelowDescription(
    descriptionEditor(page, seed.first.id),
    page.getByRole("button", { name: "Relations 1", exact: true })
  );
  for (const other of [seed.child, seed.second]) {
    const row = issueRow(page, other.id);
    const link = issueLink(page, other.id);
    await expect(link).toHaveAccessibleName(other.name);
    await row.scrollIntoViewIfNeeded();
    const blank = row.getByText(`WEB-${other.sequence_id}`, { exact: true });
    expect(await tabAsked(page, () => pressOver(page, blank, { key: "ControlOrMeta" }))).toBe(seed.address(other));
    await row.getByRole("button", { name: `${other.name} options`, exact: true }).click();
    await expect(page.getByRole("menuitem").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(peekView(page)).toBeEmpty();
    await pressOver(page, blank);
    await expectPeek(page);
    await closePeekButton(page).click();
    await expect(peekView(page)).toBeEmpty();
  }
});

test("C3: a row is read, and copied, as it is shown: its number before its name", async ({ api, page }, info) => {
  const seed = await rowsProject(api, page, info);
  for (const layout of ["list", "kanban", "calendar", "spreadsheet"] as const) {
    await seed.show(layout);
    if (layout === "list") await openIssueList(page, seed);
    else await page.goto(seed.path);
    const row = issueRow(page, seed.first.id).filter({ visible: true });
    await expect(row, layout).toHaveText(/^\s*WEB-1\s*First row/);
  }
  await page.goto(seed.address(seed.first));
  await expect(issueRow(page, seed.child.id)).toHaveText(/^\s*WEB-3\s*Child row/);
});

test("C3: a table's name may be selected by a drag from outside its row", async ({ api, page, browserName }, info) => {
  test.skip(browserName !== "chromium", "what a drag across a table's cells selects is each engine's own");
  const seed = await rowsProject(api, page, info);
  await seed.show("spreadsheet");
  await openIssueList(page, seed);
  const name = (await issueRow(page, seed.first.id).getByText("First row", { exact: true }).boundingBox())!;
  await page.mouse.move(name.x, name.y - 40);
  await page.mouse.down();
  await page.mouse.move(name.x + 40, name.y + name.height / 2, { steps: 5 });
  expect(await page.evaluate(() => window.getSelection()!.toString())).toContain("First");
  await page.mouse.up();
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, userAgent: devices["Pixel 7"].userAgent, viewport: { width: 412, height: 839 } });

  test("C3: a tap on a work item under the calendar opens its page, and one on its menu the menu", async ({
    api,
    page,
  }, info) => {
    const seed = await rowsProject(api, page, info);
    await seed.show("calendar");
    await openIssueList(page, seed);
    const row = issueRow(page, seed.first.id).filter({ visible: true });
    await row.getByRole("button", { name: "Options: First row", exact: true }).tap();
    await expect(page.getByRole("menuitem").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await issueLink(page, seed.first.id).filter({ visible: true }).tap();
    await expectArrival(page, seed.address(seed.first));
    await expect(issueTitle(page)).toHaveValue("First row");
  });
});
