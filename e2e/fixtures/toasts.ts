import { expect, type Locator, type Page } from "@playwright/test";

// The app's toasts.

/** The notification that says text, among the page's toasts. */
export function toast(page: Page, text: string): Locator {
  return page.getByLabel("Notifications", { exact: true }).getByText(text, { exact: true });
}

/**
 * Leaves page with no toast of before, closed by its close button or gone on its own, so a story that then checks that
 * a toast does not come cannot see one of them.
 *
 * A toast leaves on its own 5000 ms after it came: propel's Toast keeps the timeout of Base UI's toast provider
 * (`timeout = 5000`, @base-ui-components/react 1.0.0-beta.3), and the toast then plays its 500 ms exit, marked
 * data-ending-style, before it is removed. A click aimed at a toast as that exit begins finds its button moving, then
 * gone, and waits for it until the test's time is up (G3 on Firefox and WebKit, M6 P5b T16). So the close buttons of
 * the toasts not yet leaving are pressed in the page, all in one step that no exit can split, and the story then waits
 * until none of them, nor any toast leaving on its own, remains. Pressed in the page, a button takes neither the focus
 * nor the pointer, which stay where the story left them. A toast's close button is hidden from assistive technology
 * (its toast is read without it), so it is found by its label.
 *
 * A toast measures itself as it mounts, and again when its ResizeObserver first reports, a frame later; each measure
 * marks it as neither coming nor leaving (Base UI's ToastRoot, setHeights), and the close clears its timer. A close
 * pressed between the two measures, as a story that dismisses a toast the moment it shows can (G9 on its module's
 * sidebar, M6 P6a T13), is undone by the second: the toast stays, for good. So the buttons of those still not leaving
 * are pressed again until none remains.
 */
export async function dismissToasts(page: Page): Promise<void> {
  const close = page.getByLabel("Notifications", { exact: true }).locator('button[aria-label="Close"]');
  await expect(async () => {
    await close.evaluateAll((buttons: HTMLButtonElement[]) =>
      buttons.filter((button) => !button.closest("[data-ending-style]")).forEach((button) => button.click())
    );
    await expect(close).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 10_000 });
}

/**
 * Records what the toasts of page say from now on: the function returned gives it. A toast leaves by itself after a
 * while (dismissToasts), so a story that only looks for one at its end cannot tell that it came and went from that it
 * never came.
 */
export async function recordToasts(page: Page): Promise<() => Promise<string[]>> {
  const record = await page.getByLabel("Notifications", { exact: true }).evaluateHandle((region) => {
    const said: string[] = [];
    const hear = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) said.push(node.textContent ?? "");
      node.childNodes.forEach(hear);
    };
    new MutationObserver((mutations) => {
      for (const { addedNodes, target, type } of mutations)
        if (type === "characterData") hear(target);
        else addedNodes.forEach(hear);
    }).observe(region, { subtree: true, childList: true, characterData: true });
    return { region, said };
  });
  return () =>
    record.evaluate(({ region, said }) => {
      if (!region.isConnected) throw new Error("the page has drawn its toasts anew, and nobody has recorded those");
      return said;
    });
}
