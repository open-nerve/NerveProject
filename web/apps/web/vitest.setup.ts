/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// jsdom has no canvas. Match its null capability result for the editor emoji probe.
// Node model tests do not have HTMLCanvasElement.
if (typeof HTMLCanvasElement !== "undefined") {
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  HTMLCanvasElement.prototype.getContext = () => null;
}
// jsdom has no font loading API. Without it, what waits for the font of the icons (fontfaceobserver) measures text every
// 50 ms for three seconds, and nothing stops it: once the test file is over, it finds no document and fails the run. With
// it, it asks once. Here each font is there at once.
if (typeof document !== "undefined") Object.defineProperty(document, "fonts", { value: { load: async () => [{}] } });
