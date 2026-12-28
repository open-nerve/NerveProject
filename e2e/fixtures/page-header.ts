/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, type Locator, type Page } from "@playwright/test";

/** Long enough that a crumb of it takes all it may (150 pixels). */
export const LONG_NAME = "Everything the autumn release still needs before it can go out";

/**
 * Opens the page at path at each of widths: once it shows named, what its header is given the long name of, control, of
 * the header too, is whole in the page and nothing lies over it. By default wide; at the narrowest that has every
 * control of a header, beside the open sidebar of the projects; and on phones.
 */
export async function expectInSight(
  page: Page,
  path: string,
  named: Locator,
  control: Locator = named,
  widths: readonly number[] = [1280, 768, 480, 390]
): Promise<void> {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path);
    await expect(named, `${width} wide`).toBeVisible();
    await expect(control, `${width} wide`).toBeInViewport({ ratio: 1 });
    await control.click({ trial: true });
  }
}
