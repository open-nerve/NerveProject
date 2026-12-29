import type { BrowserContext } from "@playwright/test";

/** How many times slower `make e2e-slow` has every page's processor run; not set in any other run. */
const slower = Number(process.env.E2E_SLOW_CPU ?? 1);
if (Number.isNaN(slower)) throw new Error(`E2E_SLOW_CPU is no number of times: ${process.env.E2E_SLOW_CPU}`);

/**
 * In a run that slows its pages (E2E_SLOW_CPU), has the processor of each page that context opens be so many times
 * slower. CI's machines are slower than one that stories are written on: what a story does before the page has caught up,
 * such as a key pressed once the address has changed and the page before is still there, shows here at once.
 */
export function slowCpu(context: BrowserContext): void {
  if (slower <= 1) return;
  context.on("page", async (page) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: slower });
  });
}
