/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { vi } from "vitest";

/**
 * What jsdom lacks for the real editor (the editor-implementation modules): observers and a clipboard event to
 * construct, animations to ask for, the measures of a Range, and a page in front. Every editor is on the screen. Called
 * before each test; vi.unstubAllGlobals and vi.restoreAllMocks take back what they can.
 */
export function editorDOM() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private readonly report: IntersectionObserverCallback) {}
      observe(element: Element) {
        // Not a dialog: Headless UI measures it at a report, and closes one without a size, as all are here.
        if (!element.id.startsWith("editor-container-")) return;
        this.report([{ isIntersecting: true } as IntersectionObserverEntry], this as never);
      }
      disconnect() {}
    }
  );
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal(
    "ClipboardEvent",
    class extends Event {
      readonly clipboardData = null;
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  const unlaidOut = document.createElement("div");
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => unlaidOut.getClientRects() },
    getBoundingClientRect: { configurable: true, value: () => unlaidOut.getBoundingClientRect() },
  });
}
