// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useHashTarget } from "./use-hash-target";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let navigate: NavigateFunction;
const scrolled = vi.fn<(id: string) => void>();
/** The reports of the observers, with what each observes. */
const observing = new Map<() => void, Set<Element>>();
/** Something changes the height of element. */
const resize = (element: Element) =>
  observing.forEach((observed, report) => {
    if (observed.has(element)) report();
  });
const description = () => document.querySelector("header")!;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly report: () => void) {
        observing.set(report, new Set());
      }
      observe(element: Element) {
        observing.get(this.report)!.add(element);
      }
      disconnect() {
        observing.delete(this.report);
      }
    }
  );
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled(this.id);
  };
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  observing.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function Comment({ id }: { id: string }) {
  return <p id={id}>{useHashTarget(id) ? "linked to" : "another"}</p>;
}
function Page() {
  navigate = useNavigate();
  return (
    <main>
      <header />
      <section>
        <Comment id="a" />
        <Comment id="b" />
      </section>
    </main>
  );
}
const open = (address: string) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[address]}>
        <Page />
      </MemoryRouter>
    )
  );
const texts = () => [...document.querySelectorAll("p")].map(({ textContent }) => textContent);

it("goes to the one that the address names, and again as what is above it comes", async () => {
  await open("/browse/A-1#b");
  expect(texts()).toEqual(["another", "linked to"]);
  // The description is in no element around the comment but one that may be as high as the window, whatever is in it.
  resize(description());
  resize(document.querySelector("#a")!);
  expect(scrolled.mock.calls).toEqual([["b"], ["b"]]);
  await act(async () => navigate("#a"));
  expect(texts()).toEqual(["linked to", "another"]);
  resize(description());
  expect(scrolled.mock.calls).toEqual([["b"], ["b"], ["a"]]);
});

it.each(["wheel", "touchstart", "pointerdown", "keydown", "blur"])(
  "leaves the user alone after a %s",
  async (event) => {
    await open("/browse/A-1#b");
    resize(description());
    window.dispatchEvent(new Event(event));
    resize(description());
    expect(scrolled).toHaveBeenCalledOnce();
    expect(texts()).toEqual(["another", "linked to"]);
  }
);

it("stays with it as a field of the page loses the focus, which is not the window's", async () => {
  await open("/browse/A-1#b");
  resize(description());
  description().dispatchEvent(new FocusEvent("blur"));
  resize(description());
  expect(scrolled).toHaveBeenCalledTimes(2);
});

it("goes nowhere without a name in the address", async () => {
  await open("/browse/A-1");
  expect(observing.size).toBe(0);
  expect(texts()).toEqual(["another", "another"]);
});
