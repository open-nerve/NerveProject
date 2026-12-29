import { expect, type Locator, type Page } from "@playwright/test";

// A page's menus (Headless UI's, which CustomMenu renders), as the keyboard works them.

/** Expects item, of an open menu, to be its active one, which Enter chooses: the menu, focused, names it. */
export async function expectActive(item: Locator): Promise<void> {
  const active = () => item.evaluate((one) => document.activeElement?.getAttribute("aria-activedescendant") === one.id);
  await expect.poll(active).toBe(true);
}

/**
 * Chooses item from the menu of button as a keyboard user does: Enter on button, which has the focus, opens the menu,
 * which shows item among its items and makes its first one active; ArrowDown moves the active item down to item, and
 * Enter chooses it.
 */
export async function chooseByKeyboard(page: Page, button: Locator, item: string): Promise<void> {
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  const items = menu.getByRole("menuitem");
  const choice = menu.getByRole("menuitem", { name: item, exact: true });
  await expect(choice).toBeVisible();
  await expectActive(items.first());
  const id = (await choice.getAttribute("id")) ?? "";
  const index = await items.evaluateAll((all, wanted) => all.findIndex((each) => each.id === wanted), id);
  expect(index, `${item} is an item of the menu`).toBeGreaterThanOrEqual(0);
  for (let presses = 0; presses < index; presses++) await page.keyboard.press("ArrowDown");
  await expectActive(choice);
  await page.keyboard.press("Enter");
}

/** Expects the items of the menu open on page to stand one under another, each whole within the menu's sides. */
export async function expectItemsStacked(page: Page): Promise<void> {
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const boxes = await menu.evaluate((element) =>
    [element, ...Array.from(element.querySelectorAll("[role=menuitem]"))].map((one) => {
      const { left, right, top, bottom } = one.getBoundingClientRect();
      return { name: one.textContent, left, right, top, bottom };
    })
  );
  const [around, ...items] = boxes;
  expect(items.length, "the menu's items").toBeGreaterThan(1);
  let above = around!.top;
  for (const item of items) {
    expect(item.left, `${item.name}'s left side`).toBeGreaterThanOrEqual(around!.left);
    expect(item.right, `${item.name}'s right side`).toBeLessThanOrEqual(around!.right);
    expect(item.top, `${item.name}, under the one before`).toBeGreaterThanOrEqual(above);
    above = item.bottom;
  }
}

/**
 * Checks that the one list open on page shows beside button, which opened it (M2 design 7.7): right under it or
 * over it, and lined up with it, not where the page begins.
 */
export async function expectListBesideButton(page: Page, button: Locator): Promise<void> {
  await expectPopupBesideButton(page.getByRole("listbox"), button);
}

/** The same geometry contract for a calendar's dialog, without pretending it is a listbox. */
export async function expectPopupBesideButton(list: Locator, button: Locator): Promise<void> {
  await expect(list).toBeVisible();
  const [at, beside] = await Promise.all([list.boundingBox(), button.boundingBox()]);
  expect(at, "the list's box").not.toBeNull();
  expect(beside, "the button's box").not.toBeNull();
  if (at === null || beside === null) return;
  // Under the button, or over it when the page has no room below (Popper's flip); the list's margin is 4 px.
  const under = Math.abs(at.y - (beside.y + beside.height));
  const over = Math.abs(beside.y - (at.y + at.height));
  expect(Math.min(under, over), "from the button to the list, under it or over it").toBeLessThan(8);
  // The left edges lined up (bottom-start, as the date's calendar opens) or the right edges (bottom-end, as the
  // settings' selects open).
  const left = Math.abs(at.x - beside.x);
  const right = Math.abs(at.x + at.width - (beside.x + beside.width));
  expect(Math.min(left, right), "between the left edges or the right edges").toBeLessThan(2);
}

/** The names of the options the list open on page offers, in its order: a condition's values, the switcher's views. */
export async function offered(page: Page): Promise<string[]> {
  const options = page.getByRole("listbox").getByRole("option");
  await expect(options.first()).toBeVisible();
  return (await options.allTextContents()).map((text) => text.trim());
}
