/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { settle, until } from "./fake-time";

// What a wait of the tests bears, and how it fails.

/** Real time, whatever clock the test has. */
const later = globalThis.setTimeout;

it("waits for what comes in fake time, moving it no further", async () => {
  vi.useFakeTimers();
  const from = Date.now();
  let come = false;
  setTimeout(() => (come = true), 5_000);
  await until(() => come, "what a timer brings");
  expect(Date.now() - from).toBe(5_000);
});

it("bears what comes late in real time, long after the fake time ran out, which stands still meanwhile", async () => {
  vi.useFakeTimers();
  const from = Date.now();
  let come = false;
  later(() => (come = true), 300);
  await until(() => come, "what another thread brings", 1_000);
  expect(Date.now() - from).toBe(1_000);
});

it("fails, naming what never came, once the real time is out too", async () => {
  vi.useFakeTimers();
  // half a second of real time goes by at each look
  let now = 0;
  vi.spyOn(vi, "getRealSystemTime").mockImplementation(() => (now += 500));
  await expect(until(() => false, "the third answer", 50)).rejects.toThrow("timed out waiting for the third answer");
  await expect(settle(new Promise(() => {}), "the held write")).rejects.toThrow("the held write");
});
