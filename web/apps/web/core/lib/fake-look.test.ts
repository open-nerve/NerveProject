// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it } from "vitest";
import { isSeen, look } from "./fake-look";

// The style sheet's rules as the tests read them, by the classes the pages use: a browser gives the same.

/** One element of the classes, in a group; another beside the group. */
function page(classes: string) {
  document.body.innerHTML = `<div class="group"><p class="${classes}"><button></button></p></div><button></button>`;
  const [within, beside] = document.querySelectorAll("button");
  return { element: document.querySelector("p")!, within: within!, beside: beside! };
}

it("reads what a class gives, the last of two in the sheet's order, whatever their order on the element", () => {
  expect(look(page("z-[27]").element, "z-index")).toBe("27");
  expect(look(page("flex hidden").element, "display")).toBe(look(page("hidden flex").element, "display"));
  expect(look(page("p-1").element, "z-index")).toBeUndefined();
});

it("reads one that waits for the pointer, for the focus, or for what is in the element", () => {
  const { element, within, beside } = page("opacity-0 group-focus-within:opacity-100 group-hover:opacity-100");
  expect([isSeen(element), isSeen(element, { over: beside })]).toEqual([false, false]);
  expect(isSeen(element, { over: within })).toBe(true);
  expect(isSeen(element, { over: within, pointer: false }), "nothing hovers on a phone").toBe(false);
  within.focus();
  expect(isSeen(element)).toBe(true);
  const raised = page("z-[27] has-[[data-open]]:z-[29]");
  expect(look(raised.element, "z-index")).toBe("27");
  raised.within.setAttribute("data-open", "");
  expect(look(raised.element, "z-index")).toBe("29");
});

it("reads one that waits for the window's width", () => {
  const { element, within } = page("lg:hidden");
  expect([1023, 1024].map((width) => isSeen(element, { width }))).toEqual([true, false]);
  expect(isSeen(within, { width: 1024 }), "what is in it goes with it").toBe(false);
});

it("reads its own style before its classes, and the hidden attribute", () => {
  const { element, within } = page("block");
  element.style.display = "none";
  expect([look(element, "display"), isSeen(within)]).toEqual(["none", false]);
  element.style.display = "";
  expect(isSeen(within)).toBe(true);
  element.hidden = true;
  expect(isSeen(within)).toBe(false);
});

it("fails on a rule whose condition it cannot tell, rather than leaving it out", () => {
  const { element } = page("motion-reduce:opacity-0");
  expect(() => isSeen(element)).toThrow('cannot tell whether "(prefers-reduced-motion: reduce)" holds');
  expect(document.querySelector("[data-under-pointer]")).toBeNull();
});
