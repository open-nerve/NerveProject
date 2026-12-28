import type { Locator, Page } from "@playwright/test";

// Where the keyboard's keys take the focus.

/** The key that moves the focus to the next control, buttons too: Option+Tab in WebKit on macOS, as in Safari. */
export function tabKey(browserName: string): string {
  return browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
}

/**
 * Presses key (tabKey) on page until the focus is back where it was, at most presses times, and gives the stops in
 * order: each the focused element's aria-label, else its placeholder, else its text, marked "outside: " when within
 * does not hold it.
 */
export async function tabStops(page: Page, within: Locator, key: string, presses = 12): Promise<string[]> {
  const box = await within.elementHandle();
  const start = await page.evaluateHandle(() => document.activeElement);
  const from = async (stops: string[]): Promise<string[]> => {
    await page.keyboard.press(key);
    const { stop, back } = await page.evaluate(
      ({ inside, first }) => {
        const focused = document.activeElement;
        const name =
          focused?.getAttribute("aria-label") ||
          focused?.getAttribute("placeholder") ||
          focused?.textContent?.trim() ||
          focused?.tagName ||
          "";
        return { stop: inside?.contains(focused) ? name : `outside: ${name}`, back: focused === first };
      },
      { inside: box, first: start }
    );
    return back || stops.length === presses - 1 ? [...stops, stop] : from([...stops, stop]);
  };
  return from([]);
}

/**
 * Presses Tab on page until the focus is back where it was, at most presses times, and gives the stops in order: each
 * the focused element's label, a field's id or a button's text, marked "outside: " when within does not hold it.
 */
export async function tabCycle(page: Page, within: Locator, presses = 40): Promise<string[]> {
  const box = await within.elementHandle();
  const start = await page.evaluateHandle(() => document.activeElement);
  // each press waits for the one before it: a stop after another
  const from = async (stops: string[]): Promise<string[]> => {
    await page.keyboard.press("Tab");
    const { stop, back } = await page.evaluate(
      ({ inside, first }) => {
        const focused = document.activeElement;
        const field = focused?.matches("input, textarea") ? focused.id : focused?.textContent?.trim();
        const name = focused?.getAttribute("aria-label") || field || focused?.tagName || "";
        return { stop: inside?.contains(focused) ? name : `outside: ${name}`, back: focused === first };
      },
      { inside: box, first: start }
    );
    return back || stops.length === presses - 1 ? [...stops, stop] : from([...stops, stop]);
  };
  return from([]);
}

/**
 * Counts the keydowns of key that reach page's document from now on, where a page-wide shortcut listens (a modal's
 * Escape, for one): the function returned gives the count so far.
 */
export async function keydownsReachingDocument(page: Page, key: string): Promise<() => Promise<number>> {
  const reached = await page.evaluateHandle((pressed) => {
    const count = { value: 0 };
    document.addEventListener("keydown", (event) => {
      if (event.key === pressed) count.value += 1;
    });
    return count;
  }, key);
  return async () => (await reached.jsonValue()).value;
}
