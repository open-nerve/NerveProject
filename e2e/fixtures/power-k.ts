import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { modalDialog } from "./dialogs";

/** Uses the real cmdk roving selection; an empty root query never invokes retired search. */
export async function highlightCommand(page: Page, name: RegExp, input: Locator = page.getByRole("combobox")) {
  const target = page.getByRole("option", { name });
  await expect(target).toBeVisible();
  const count = await page.getByRole("option").count();
  const advance = async (remaining: number): Promise<void> => {
    if (remaining === 0 || (await target.getAttribute("aria-selected")) === "true") return;
    await input.press("ArrowDown");
    await advance(remaining - 1);
  };
  await advance(count + 1);
  await expect(target).toHaveAttribute("aria-selected", "true");
  return target;
}

export async function selectCommand(page: Page, name: RegExp, input: Locator = page.getByRole("combobox")) {
  await highlightCommand(page, name, input);
  await input.press("Enter");
}

/**
 * Opens the palette from closed. A palette a pick or Escape has just closed stays a modal dialog (aria-modal true)
 * through its exit animation, until it unmounts; that is waited out first. Opened again during the exit, Headless UI
 * reverses it on the same panel and moves no focus, and a panel whose exit ended before its backdrop's has been hidden
 * meanwhile, its search giving the focus to the dialog (ModalCore's keepFocusIn), which then keeps it (M8/P1a
 * checkpoint 1, H20).
 */
export async function openCommands(page: Page) {
  await expect(modalDialog(page), "the palette closed before it opens").toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("combobox")).toBeFocused();
  await expect(page.getByRole("combobox")).toHaveValue("");
}
