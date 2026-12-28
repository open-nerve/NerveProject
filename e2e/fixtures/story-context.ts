import { type BrowserContext, expect } from "@playwright/test";

import { holdClicks } from "./held-clicks";
import { repeatedIdsMessage, watchForRepeatedIds } from "./repeated-ids";

/**
 * The context fixture of the bases whose stories use the test's own page: its pages must have had no id twice as the
 * story ends. A browser that a story opens beside it, or instead of it as the clock stories do, is newBrowser's
 * (people.ts).
 */
export async function storyContext(
  { context }: { context: BrowserContext },
  use: (context: BrowserContext) => Promise<void>
): Promise<void> {
  holdClicks(context);
  const repeatedIds = await watchForRepeatedIds(context);
  await use(context);
  expect(await repeatedIds(), repeatedIdsMessage).toEqual([]);
}
