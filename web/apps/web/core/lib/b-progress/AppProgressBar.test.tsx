// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Navigation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AppProgressBar from "./AppProgressBar";

// When the bar at the top of the page is there: from a navigation's start until it is over, whatever it goes through.

const navigation = vi.hoisted(() => ({ state: "idle" as Navigation["state"] }));
const bar = vi.hoisted(() => ({ on: false, started: 0 }));
vi.mock("react-router", () => ({ useNavigation: () => navigation }));
vi.mock("@bprogress/core", () => ({
  BProgress: {
    configure: () => {},
    render: () => {},
    isStarted: () => bar.on,
    start: () => {
      bar.on = true;
      bar.started += 1;
    },
    done: () => (bar.on = false),
  },
}));

let root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  Object.assign(bar, { on: false, started: 0 });
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});
const go = (state: Navigation["state"]) => {
  navigation.state = state;
  return act(async () => root.render(<AppProgressBar />));
};
const pass = () => act(async () => void (await vi.advanceTimersByTimeAsync(1)));

it.each<{ through: Navigation["state"][] }>([{ through: ["loading"] }, { through: ["submitting", "loading"] }])(
  "is there once for a navigation that goes through $through at once, and gone when it is over",
  async ({ through }) => {
    await go("idle");
    await pass();
    expect(bar.started).toBe(0);
    for (const state of through)
      // oxlint-disable-next-line no-await-in-loop
      await go(state);
    await pass();
    expect(bar).toEqual({ on: true, started: 1 });
    await go("idle");
    expect(bar).toEqual({ on: false, started: 1 });
  }
);

it("is not there for a navigation that is over at once", async () => {
  await go("idle");
  await go("loading");
  await go("idle");
  await pass();
  expect(bar.started).toBe(0);
});
