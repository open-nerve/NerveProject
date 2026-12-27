// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UnloadedPage } from "./unloaded";

const asset = vi.hoisted(() => ({ reloads: false, recover: vi.fn() }));
vi.mock("@/lib/stale-asset-error", () => ({
  reloadsForStaleAsset: () => asset.reloads,
  recoverFromStaleAsset: asset.recover,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  asset.recover.mockClear();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const show = () => act(async () => root.render(<UnloadedPage onGoHome={vi.fn()} />));
const title = () => host.querySelector("h1")?.textContent;

it("waits for the load by itself, and says so once that has not come", async () => {
  asset.reloads = true;
  await show();
  expect(asset.recover).toHaveBeenCalled();
  expect(title()).toBeUndefined();
  await act(async () => vi.advanceTimersByTime(10_000));
  expect(title()).toContain("page_error.unloaded_title");
});

it("stays, to be retried again, when the server does not answer the retry", async () => {
  asset.reloads = false;
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  await show();
  expect(asset.recover).not.toHaveBeenCalled();
  const retry = [...host.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!;
  await act(async () => retry.click());
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(title()).toContain("page_error.unloaded_title");
  expect(retry.disabled).toBe(false);
});
