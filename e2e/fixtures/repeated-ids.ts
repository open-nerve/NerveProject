import type { BrowserContext } from "@playwright/test";

/**
 * Looks at every page of the context, over and over while it is open, for a DOM id that two of its elements have: what
 * looks for an element by its id (a drop's highlight, a label, a link's `#`) finds the first of them, whichever was
 * meant. Gives those found so far, each with its page. The parts of pictures are left out: an icon drawn twice names its
 * clip path twice, alike.
 */
export async function watchForRepeatedIds(context: BrowserContext): Promise<() => string[]> {
  const found = new Set<string>();
  await context.exposeBinding("reportRepeatedId", (_, repeated: string) => {
    found.add(repeated);
  });
  await context.addInitScript(() => {
    const report = (window as unknown as { reportRepeatedId: (repeated: string) => Promise<void> }).reportRepeatedId;
    setInterval(() => {
      const ids = new Set<string>();
      document.querySelectorAll("[id]:not(svg *)").forEach(({ id }) => {
        // the page may be left before it has reported
        if (ids.has(id)) report(`${id} on ${window.location.pathname}`).catch(() => undefined);
        ids.add(id);
      });
    }, 250);
  });
  return () => [...found];
}
