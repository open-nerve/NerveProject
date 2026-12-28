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
  // a press after another, as many as items come before item
  const down = async (presses: number): Promise<void> => {
    if (presses === 0) return;
    await page.keyboard.press("ArrowDown");
    return down(presses - 1);
  };
  const index = await items.evaluateAll((all, wanted) => all.findIndex((each) => each.id === wanted), id);
  expect(index, `${item} is an item of the menu`).toBeGreaterThanOrEqual(0);
  await down(index);
  await expectActive(choice);
  await page.keyboard.press("Enter");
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
