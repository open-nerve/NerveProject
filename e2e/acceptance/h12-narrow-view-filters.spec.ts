/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expectQuietConsole, watchPage } from "../fixtures/browser";
import { tabKey } from "../fixtures/cycle-pages";
import { filterOption } from "../fixtures/intake-pages";
import { transitionsEnded } from "../fixtures/settings-pages";
import { expect, test } from "../fixtures/test";
import { listedViews, pageMain, viewWorld, viewsPath } from "../fixtures/view-pages";

// H12's acceptance check of the filters' button of a project's views list on a narrow screen (M7 P8 spec 2.9), which no
// story reached: the list's stories run 1280 px wide and the narrow ones visit a view's page alone. The narrow header
// (views/(list)/mobile-header.tsx) gives FiltersDropdown a button of its own (menuButton), which the shared component
// makes the popover's button, named by its title (M3 closeout spec 2.9). M3's handoff (handoffs/M3-closeout.md §3,
// "筛选的按钮") asks of each of M7's callers what the stories assert of the other three: the button's name, its
// aria-expanded, and the focus back on it after Escape. In each engine; the world is made through the API.

// 700 px wide, Web's views list offers alice its filters in the narrow header, one button named Filters that says it
// is closed; Enter opens it, which it says, Tab moves within its panel and Escape closes it, which it says, the focus
// back on it; a click opens it again, bob as the owner lists his own, and Escape closes it, the focus back on it.
test("H12 (acceptance): 700 px wide, the views list gives its filters in the narrow header", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const w = await viewWorld(api, testInfo);
  await w.view(w.alice, { name: "Roadmap" });
  await w.view(w.bob, { name: "Bugs" });
  const key = tabKey(browserName);

  // Below md (768 px) the wide header's order and filters are out of the page (hidden md:flex) and the narrow header
  // shows its own: the one button named Filters is the narrow header's.
  const page = await signedInPage(w.alice.tokens);
  const watch = await watchPage(page);
  await page.setViewportSize({ width: 700, height: 720 });
  await page.goto(viewsPath(w.slug, w.web.id));
  const listed = () => listedViews(page);
  // the last changed first
  await expect.poll(listed).toEqual(["Bugs", "Roadmap"]);
  const filters = pageMain(page).getByRole("button", { name: "Filters", exact: true });
  await expect(filters).toBeVisible();
  await expect(filters).toHaveAccessibleName("Filters");
  // The panel the button controls, bound anew at each opening, once the button says it is open: it mounts afresh, under
  // a new id, each time it opens.
  const openPanel = async () => {
    await expect(filters).toHaveAttribute("aria-expanded", "true");
    const panel = page.locator(`[id="${await filters.getAttribute("aria-controls")}"]`);
    await expect(panel).toBeVisible();
    await transitionsEnded(panel);
    return panel;
  };

  // By the keyboard: Enter opens it; the focus within its panel, Tab keeps it there; Escape closes it, back on it.
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await filters.focus();
  await page.keyboard.press("Enter");
  const panel = await openPanel();
  await page.keyboard.press(key);
  await expect
    .poll(() => panel.evaluate((element) => element.contains(element.ownerDocument.activeElement)))
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(filters).toBeFocused();

  // By the pointer: a click opens it; bob as the owner lists his own; Escape closes it, back on it.
  await filters.click();
  await filterOption(await openPanel(), "Created by", /Bob$/).click();
  await expect.poll(listed).toEqual(["Bugs"]);
  await page.keyboard.press("Escape");
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(filters).toBeFocused();

  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});
