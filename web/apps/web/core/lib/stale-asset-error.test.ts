/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let kept: Map<string, string>;
let reload: ReturnType<typeof vi.fn>;
const refuse = () => {
  throw new Error("closed");
};
/** A load of the tab, the module anew, over what the tab kept (kept). */
const tab = async (version: string, { onLine = true, closed = false } = {}) => {
  vi.resetModules();
  vi.stubGlobal("window", { __reactRouterManifest: { version }, location: { reload } });
  vi.stubGlobal("navigator", { onLine });
  vi.stubGlobal("sessionStorage", {
    getItem: closed ? refuse : (key: string) => kept.get(key) ?? null,
    setItem: closed ? refuse : (key: string, value: string) => void kept.set(key, value),
  });
  return import("./stale-asset-error");
};
beforeEach(() => {
  kept = new Map();
  reload = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("loads the tab again once for a build, however long the file took to fail again", async () => {
  vi.useFakeTimers();
  const first = await tab("one");
  expect(first.reloadsForStaleAsset()).toBe(true);
  first.recoverFromStaleAsset();
  // the paths to one failure share it: under way, it is the same reload still
  expect(first.reloadsForStaleAsset()).toBe(true);
  first.recoverFromStaleAsset();
  expect(reload).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(3_600_000);
  const again = await tab("one");
  expect(again.reloadsForStaleAsset()).toBe(false);
  again.recoverFromStaleAsset();
  expect(reload).toHaveBeenCalledTimes(1);
});

it("does so again on the next build", async () => {
  (await tab("one")).recoverFromStaleAsset();
  (await tab("two")).recoverFromStaleAsset();
  expect(reload).toHaveBeenCalledTimes(2);
});

it.each([
  ["the network is gone", { onLine: false }],
  ["the browser keeps nothing for the site", { closed: true }],
])("never does by itself while %s", async (_, state) => {
  const { reloadsForStaleAsset, recoverFromStaleAsset } = await tab("one", state);
  expect(reloadsForStaleAsset()).toBe(false);
  recoverFromStaleAsset();
  expect(reload).not.toHaveBeenCalled();
});
