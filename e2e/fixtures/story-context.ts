import { type BrowserContext, expect } from "@playwright/test";

import { faultsMessage, watchForFaults } from "./document-faults";
import { holdClicks } from "./held-clicks";
import { slowCpu } from "./slow-cpu";

/**
 * The context fixture of the bases whose stories use the test's own page: its pages must have had no fault
 * (watchForFaults) as the story ends. A browser that a story opens beside it, or instead of it as the clock stories do,
 * is newBrowser's (people.ts).
 */
export async function storyContext(
  { context }: { context: BrowserContext },
  use: (context: BrowserContext) => Promise<void>
): Promise<void> {
  holdClicks(context);
  slowCpu(context);
  const faults = await watchForFaults(context);
  await use(context);
  expect(await faults(), faultsMessage).toEqual([]);
}
