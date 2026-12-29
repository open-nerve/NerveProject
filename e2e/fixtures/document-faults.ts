import type { BrowserContext } from "@playwright/test";

/** What the init script leaves in each page: what is wrong with its document now, each fault with the page's address. */
type Watched = Window & { documentFaults?: () => string[] };

/**
 * Looks at every page of the context, over and over while it is open, for what the page does not show of itself. The
 * function returned gives the faults found so far, each with its page, and looks once more at the pages still open:
 * where a story holds the page's clock, that is the only look.
 *
 * - A DOM id that two of its elements have: what looks for an element by its id (a drop's highlight, a label, a link's
 *   `#`) finds the first of them, whichever was meant. The parts of pictures are left out: an icon drawn twice names its
 *   clip path twice, alike.
 * - A control inside a link or a button: a screen reader has one of the two alone, named by all that is in it, and which
 *   of them a press is for differs from one browser to another. A row's link holds its title, its controls lie beside it
 *   (the app's row-link.tsx). An element that only scripts give the focus (tabindex -1) is no control by that.
 * - A row's link (row-link.tsx) whose layer is not its row's, as something between the two is positioned: the rest of
 *   the row then does nothing. Or a control of the row under that layer: a press on it opens the work item instead.
 * - A Tab stop that shows as the pointer comes over what is around it (group-hover), and not as the keyboard comes to
 *   it: whoever tabs there sees nothing. One that is hidden is no stop at all, so its own focus cannot show it. What is
 *   the pointer's alone is no Tab stop (tabindex -1), and says so where it is written.
 * - An open menu that scrolls sideways, or an item of one that reaches out of it: what is there is cut off, and nothing
 *   says that there is more.
 * - A menu or a panel that Popper places by the window (fixed), and that stands elsewhere, away from its button: what is
 *   translated, even by 0, holds what is fixed in it as the window would, and Popper does not know. It takes three
 *   looks in a row that find it as far away: what is around it may be coming in still, and Popper places it anew a
 *   moment after the window changes its size.
 * - A menu or a panel that a transition brings to where Popper or Floating UI places it: it comes sliding in from
 *   elsewhere, and a press on it that begins meanwhile ends on what has slid under the pointer.
 *
 * What it does not see: a fault that is there for less than a quarter of a second, or of a menu or a panel, which it
 * looks at in each frame, for less than that; one on nothing that a story opens; a thing that acts by a click handler
 * alone, no control by its element or its role, as is the title in the breadcrumbs' button
 * (navigation-search-dropdown.tsx says why); a control in a menu's item, an option, a tab, a summary or a label; a layer
 * kept from its row by an element that is not positioned but holds it all the same, by a transform or by containment,
 * say; and what the pointer shows by anything but Tailwind's group-hover, as the editor's own style sheet.
 */
export async function watchForFaults(context: BrowserContext): Promise<() => Promise<string[]>> {
  const found = new Set<string>();
  await context.exposeBinding("reportFaults", (_, faults: string[]) => {
    for (const one of faults) found.add(one);
  });
  await context.addInitScript(() => {
    const watched = window as unknown as Watched & { reportFaults: (faults: string[]) => Promise<void> };
    const outer = ["a[href]", "button", "[role=button]", "[role=link]"];
    const roles = ["button", "link", "checkbox", "radio", "switch", "combobox", "textbox", "slider", "tab", "menuitem"];
    const inner = ["a[href]", "button", "input:not([type=hidden])", "select", "textarea", "summary", "iframe"].concat(
      ["audio", "video", "[contenteditable=true]", "[tabindex]:not([tabindex^='-'])"],
      roles.map((role) => `[role=${role}]`)
    );
    const nested = outer.flatMap((one) => inner.map((other) => `${one} ${other}`)).join(",");
    /* oxlint-disable unicorn/consistent-function-scoping -- the page has this script alone */
    const said = (element: Element) => {
      const name = element.getAttribute("aria-label") ?? element.textContent ?? "";
      const role = element.getAttribute("role");
      return `${element.tagName.toLowerCase()}${role ? `[role=${role}]` : ""} "${name.trim().slice(0, 40)}"`;
    };
    const controls = inner.join(",");
    const positioned = (element: Element) => getComputedStyle(element).position !== "static";
    const comesAfter = (first: Element, other: Element) =>
      (first.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    // by Tailwind's names of its classes: an element that is taken away, or only out of sight, until its group is
    // hovered, and that no focus shows; one that is taken away has no focus of its own
    const ways = [
      {
        hidden: /(?:^|[\s:])(?:hidden|invisible)(?!\S)/,
        pointer: /(?:^|[\s:])group-hover(?:\/[\w-]+)?:(?:(?:inline-)?(?:flex|block|grid)|inline|visible)(?!\S)/,
        keyboard: /group-[^\s:]*focus\S*:(?:(?:inline-)?(?:flex|block|grid)|inline|visible)(?!\S)/,
      },
      {
        hidden: /(?:^|[\s:])(?:opacity-0|sr-only)(?!\S)/,
        pointer: /(?:^|[\s:])group-hover(?:\/[\w-]+)?:(?:opacity-[1-9]\d*|not-sr-only)(?!\S)/,
        keyboard: /focus\S*:(?:opacity-[1-9]\d*|not-sr-only)(?!\S)/,
      },
    ];
    const unlessHovered = /not-group-hover(?:\/[\w-]+)?:(?!\S*focus)\S*(?:hidden|invisible|opacity-0|sr-only)(?!\S)/;
    const showsToPointerAlone = (classes: string) =>
      unlessHovered.test(classes) ||
      ways.some((way) => way.hidden.test(classes) && way.pointer.test(classes) && !way.keyboard.test(classes));
    /* oxlint-enable unicorn/consistent-function-scoping */
    // how far from its button each panel stood at the last look, and how many looks in a row have found it there
    const strayed = new Map<Element, { x: number; y: number; looks: number }>();
    const popupFaults = () => {
      const page = `on ${window.location.pathname}`;
      const faults = new Set<string>();
      document.querySelectorAll("[role=menu]").forEach((menu) => {
        const { left, right } = menu.getBoundingClientRect();
        menu.querySelectorAll("[role=menuitem]").forEach((item) => {
          const box = item.getBoundingClientRect();
          if (box.left < left - 1 || box.right > right + 1) faults.add(`${said(item)} reaches out of its menu ${page}`);
        });
        [menu, ...Array.from(menu.querySelectorAll("*"))].forEach((part) => {
          if (part.scrollWidth > part.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(part).overflowX))
            faults.add(`${said(menu)} scrolls sideways ${page}`);
        });
      });
      document.querySelectorAll<HTMLElement>("[data-popper-placement]").forEach((panel) => {
        const { position, opacity, transform } = getComputedStyle(panel);
        const { e, f } = new DOMMatrixReadOnly(transform);
        const { left, right, top, bottom } = panel.getBoundingClientRect();
        const x = (panel.style.right === "0px" ? right - document.documentElement.clientWidth : left) - e;
        const y = (panel.style.bottom === "0px" ? bottom - document.documentElement.clientHeight : top) - f;
        const last = strayed.get(panel);
        const isStill = last !== undefined && Math.abs(last.x - x) < 0.5 && Math.abs(last.y - y) < 0.5;
        const looks = isStill ? last.looks + 1 : 1;
        strayed.set(panel, { x, y, looks });
        // one not shown stands nowhere; one that fades moves by itself, as it comes in, or stays where it was, as it goes
        const isShown = position === "fixed" && opacity === "1" && right > left;
        if (isShown && Math.max(Math.abs(x), Math.abs(y)) > 2 && looks >= 3)
          faults.add(`${said(panel)} stands away from its button ${page}`);
      });
      document.getAnimations().forEach((animation) => {
        if (!(animation instanceof CSSTransition) || !(animation.effect instanceof KeyframeEffect)) return;
        const { target, pseudoElement } = animation.effect;
        const { transitionProperty: by } = animation;
        if (!(target instanceof HTMLElement) || pseudoElement) return;
        // Popper and Floating UI write all of where a panel stands on it, its position too. The editor's bar over a
        // selection glides as that moves, on purpose: Tippy, which draws it, has it do so only once it has opened
        const isPlaced = /absolute|fixed/.test(target.style.position) && !target.matches("[data-tippy-root]");
        // a scale is of the transform as well, of the distance that it moves the panel by
        const placedBy = /^(?:transform|top|right|bottom|left)$/.test(by)
          ? by
          : by === "scale"
            ? "transform"
            : undefined;
        if (isPlaced && placedBy && target.style.getPropertyValue(placedBy) !== "")
          faults.add(`${said(target)} takes its time to where it is placed ${page}`);
      });
      return [...faults];
    };
    watched.documentFaults = () => {
      const page = `on ${window.location.pathname}`;
      const seen = new Set<string>();
      const faults = new Set<string>();
      document.querySelectorAll("[id]:not(svg *)").forEach(({ id }) => {
        if (seen.has(id)) faults.add(`two elements of the id ${id} ${page}`);
        seen.add(id);
      });
      document.querySelectorAll(nested).forEach((control) => {
        const around = control.parentElement?.closest(outer.join(","));
        if (around) faults.add(`${said(control)} inside ${said(around)} ${page}`);
      });
      document.querySelectorAll("a[data-row-link]").forEach((link) => {
        let layer: Element | null = link;
        while (layer && !positioned(layer)) layer = layer.parentElement;
        if (!layer?.matches("[data-linked-row]")) {
          faults.add(`the layer of ${said(link)} is not its row's ${page}`);
          return;
        }
        layer.querySelectorAll(controls).forEach((control) => {
          let over = control;
          while (over !== layer && !(positioned(over) && comesAfter(link, over))) over = over.parentElement!;
          if (over === layer && !link.contains(control))
            faults.add(`${said(control)} lies under ${said(link)} ${page}`);
        });
      });
      document.querySelectorAll('[class*="group-hover"]').forEach((element) => {
        if (!showsToPointerAlone(element.getAttribute("class") ?? "")) return;
        const report = (one: Element) => {
          if (one.matches(controls) && (one as HTMLElement).tabIndex >= 0)
            faults.add(`${said(one)} shows to the pointer alone ${page}`);
        };
        report(element);
        element.querySelectorAll(controls).forEach(report);
      });
      return [...faults, ...popupFaults()];
    };
    const told = new Set<string>();
    const tell = (faults: string[]) => {
      const fresh = faults.filter((one) => !told.has(one));
      for (const one of fresh) told.add(one);
      // the page may be left before it has reported
      if (fresh.length > 0) watched.reportFaults(fresh).catch(() => undefined);
    };
    setInterval(() => tell(watched.documentFaults?.() ?? []), 250);
    // a menu is chosen from and gone sooner than that
    const eachFrame = () => {
      tell(popupFaults());
      requestAnimationFrame(eachFrame);
    };
    requestAnimationFrame(eachFrame);
  });
  return async () => {
    for (const page of context.pages())
      // a page on its way elsewhere has none to show
      for (const one of await page.evaluate(() => (window as Watched).documentFaults?.() ?? []).catch(() => []))
        found.add(one);
    return [...found];
  };
}

/** What a story says of the faults that watchForFaults found, as it ends with the context. */
export const faultsMessage = "faults of the pages' documents";
