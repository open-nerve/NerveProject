/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

import { afterEach, expect, it, vi } from "vitest";

// vitest.config.ts gives the fake clock a fixed start (M7-M8-07.7), so a test's literal dates mean the same thing on
// every day the suite runs. These cells state how that start combines with what a test asks for.
const CONFIGURED = "2026-12-01T04:00:00.000Z";
const OWN = Date.UTC(2031, 5, 15, 9);
const now = () => new Date().toISOString();

afterEach(() => {
  vi.useRealTimers();
});

it("starts a fake clock installed without arguments at the configured moment, not at the machine's date", () => {
  vi.useFakeTimers();
  expect(now()).toBe(CONFIGURED);
});

it("starts a fake clock at the test's own now, which overrides the configured moment", () => {
  vi.useFakeTimers({ now: OWN });
  expect(Date.now()).toBe(OWN);
});

it("goes back to the configured moment when installed again without arguments while already faking", () => {
  vi.useFakeTimers({ now: OWN });
  vi.advanceTimersByTime(60_000);
  vi.useFakeTimers();
  expect(now()).toBe(CONFIGURED);
});

it("starts at the configured moment when the options a test gives leave out now", () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  expect(now()).toBe(CONFIGURED);
});
