/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, vi } from "vitest";
import { signedIn } from "@/lib/auth/fake-tab";

// Each test starts in a tab that is signed in, as login x; one of another session says so (fake-tab.ts).
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
beforeEach(() => signedIn());

// jsdom has no canvas. Match its null capability result for the editor emoji probe.
// Node model tests do not have HTMLCanvasElement.
if (typeof HTMLCanvasElement !== "undefined") {
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  HTMLCanvasElement.prototype.getContext = () => null;
}
// jsdom has no font loading API. Here the page has every font, the icons' among them.
if (typeof document !== "undefined") {
  const fonts = Object.assign([{ family: "Material Symbols Rounded" }], { check: () => true });
  Object.defineProperty(document, "fonts", { value: fonts });
}
