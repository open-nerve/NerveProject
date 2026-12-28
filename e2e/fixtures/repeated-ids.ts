import type { BrowserContext } from "@playwright/test";

/** What the init script leaves in each page: the ids that two of its elements have now, each with the page's address. */
type Watched = Window & { repeatedIds?: () => string[] };

/**
 * Looks at every page of the context, over and over while it is open, for a DOM id that two of its elements have: what
 * looks for an element by its id (a drop's highlight, a label, a link's `#`) finds the first of them, whichever was
 * meant. The function returned gives those found so far, each with its page, and looks once more at the pages still open:
 * where a story holds the page's clock, that is the only look. The parts of pictures are left out: an icon drawn twice
 * names its clip path twice, alike.
 */
export async function watchForRepeatedIds(context: BrowserContext): Promise<() => Promise<string[]>> {
  const found = new Set<string>();
  await context.exposeBinding("reportRepeatedIds", (_, repeated: string[]) => {
    for (const one of repeated) found.add(one);
  });
  await context.addInitScript(() => {
    const watched = window as unknown as Watched & { reportRepeatedIds: (repeated: string[]) => Promise<void> };
    watched.repeatedIds = () => {
      const seen = new Set<string>();
      const repeated = new Set<string>();
      document.querySelectorAll("[id]:not(svg *)").forEach(({ id }) => {
        if (seen.has(id)) repeated.add(`${id} on ${window.location.pathname}`);
        seen.add(id);
      });
      return [...repeated];
    };
    setInterval(() => {
      const repeated = watched.repeatedIds?.() ?? [];
      // the page may be left before it has reported
      if (repeated.length > 0) watched.reportRepeatedIds(repeated).catch(() => undefined);
    }, 250);
  });
  return async () => {
    for (const page of context.pages())
      // a page on its way elsewhere has none to show
      for (const one of await page.evaluate(() => (window as Watched).repeatedIds?.() ?? []).catch(() => []))
        found.add(one);
    return [...found];
  };
}

/** What a story says of ids that watchForRepeatedIds found, as it ends with the context. */
export const repeatedIdsMessage = "DOM ids that two elements of a page had";
