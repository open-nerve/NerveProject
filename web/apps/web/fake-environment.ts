/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// What every test starts with, and leaves (vitest.config.ts): what stands in, in all of them, for what no test has, and
// what jsdom lacks of a browser. A test whose own subject is one of the modules below takes the real one back
// (vi.unmock); one that needs another stand-in for it gives its own.

import { afterEach, beforeEach, vi } from "vitest";
import { signedIn } from "@/lib/auth/fake-tab";
import { lostFocus, watchFocus } from "@/lib/fake-lost-focus";
import { toasts } from "@/lib/fake-toast";

// The tab is signed in, as login x: a test of another session says so (fake-tab.ts).
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
// A text is its key. A test that reads the values a text is given takes fake-i18n-values.ts.
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
// What the page says is in `toasts` (fake-toast.ts), none as a test starts.
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// There is no layout, so nothing scrolls and nothing is out of view.
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));
vi.mock("@/components/core/render-if-visible-HOC", () => import("@/components/core/fake-render-if-visible"));

beforeEach(() => {
  signedIn();
  toasts.length = 0;
});
// The clock, the spies and the globals a test put in place go with it, after what the test does itself.
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Node model tests do not have a document.
if (typeof document !== "undefined") {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // No size changes, and nothing comes into view, unless a test says so.
  const watchesNothing = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.assign(globalThis, { ResizeObserver: watchesNothing, IntersectionObserver: watchesNothing });
  // A mouse's screen, with no preference of its own.
  window.matchMedia = () => Object.assign(new EventTarget(), { matches: false }) as MediaQueryList;
  Object.assign(Element.prototype, { getAnimations: () => [], scrollIntoView: () => {}, scrollTo: () => {} });
  // jsdom has no canvas. Match its null capability result for the editor emoji probe.
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  HTMLCanvasElement.prototype.getContext = () => null;
  // Here the page has every font, the icons' among them.
  const fonts = Object.assign([{ family: "Material Symbols Rounded" }], { check: () => true });
  Object.defineProperty(document, "fonts", { value: fonts });

  watchFocus();
  afterEach(() => {
    const controls = lostFocus();
    if (controls.length > 0)
      throw new Error(
        `Natively disabled with the focus on it, which loading keeps (PlainButton): ${controls.join("\n")}`
      );
  });
}
