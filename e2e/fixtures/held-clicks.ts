import type { BrowserContext, Locator } from "@playwright/test";

/** How long `make e2e-held` has every click held down, in milliseconds; not set in any other run. */
const held = Number(process.env.E2E_HOLD_CLICKS ?? 0);
if (Number.isNaN(held)) throw new Error(`E2E_HOLD_CLICKS is no number of milliseconds: ${process.env.E2E_HOLD_CLICKS}`);

let holding = false;

/**
 * In a run that holds its clicks (E2E_HOLD_CLICKS), makes every locator's click last that long, from the first page of
 * the context on. Playwright lets go of what it presses at once, so an interface that moves from under a press makes it
 * miss only now and then: held, the miss shows. A click that says how long it lasts keeps that: one that is not to be
 * held passes `delay: 0`, with the reason.
 */
export function holdClicks(context: BrowserContext): void {
  if (held === 0) return;
  // Playwright exports no Locator to change, so it is taken from a page; every page of the worker has the same.
  context.once("page", (page) => {
    if (holding) return;
    holding = true;
    const locators = Object.getPrototypeOf(page.locator("html")) as Locator;
    const click = locators.click;
    locators.click = function (this: Locator, options) {
      return click.call(this, { delay: held, ...options });
    };
  });
}
