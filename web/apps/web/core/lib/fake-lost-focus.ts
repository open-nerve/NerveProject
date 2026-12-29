/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The focus as a browser has it and jsdom does not. A press gives a button the focus (but in Safari). A control natively
// disabled under the focus loses it, to the page's body, and is not given it back: whoever works by the keyboard starts
// again at the page's top. jsdom leaves it there, so that no test would see it go: every test of a page is watched for
// it, and fails by it (fake-environment.ts).

const lost: string[] = [];

function look() {
  const held = document.activeElement;
  // on a touch screen no one works by the focus (PlainButton)
  if (!held?.matches(":disabled") || window.matchMedia("(hover: none)").matches) return;
  // What a dialog over it, or a menu that closes, has taken the focus from already: isOutOfReach, by itself, as every
  // test loads this file, and would load the whole of @nerve/utils by it.
  if (held.closest('[inert], [aria-hidden="true"]')) return;
  // a dialog keeps the focus of its fields, and gives it back (keepFocusIn)
  if (held.closest('[role="dialog"]') && !(held instanceof HTMLButtonElement)) return;
  const name = held.getAttribute("aria-label") ?? held.textContent;
  lost.push([name, held.outerHTML.slice(0, 300)].filter(Boolean).join(": "));
}

/** From here on the document's presses give the focus, and it is watched. */
export function watchFocus() {
  document.addEventListener(
    "click",
    ({ target }) => target instanceof Element && target.closest("button")?.focus(),
    true
  );
  // a microtask on: after what the page does about it as it draws, which a browser waits for too
  new MutationObserver(() => queueMicrotask(look)).observe(document, {
    attributes: true,
    attributeFilter: ["disabled"],
    subtree: true,
  });
}

/** The controls that lost the focus since it was last asked: the name of each, if it has one, and its markup. */
export const lostFocus = () => lost.splice(0);
