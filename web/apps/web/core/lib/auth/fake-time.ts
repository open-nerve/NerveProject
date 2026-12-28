/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Waiting under vitest's fake timers: time moves only when a test moves it, and every wait has a deadline, so a test that
// would hang fails instead. The deadline is in fake time, which passes in some fifty real milliseconds. What does not
// hang on the fake clock, a module's loading or another thread's work, may take longer on a busy machine: once the
// fake time has run out a wait goes on looking, that time standing still, for LATE real milliseconds.

import { vi } from "vitest";

/** How long a wait still looks, in real milliseconds, once its fake time has run out. */
const LATE = 2_000;

/** Moves the fake time on by ms. A wait on what React draws gives its own, in an act. */
type Move = (ms: number) => Promise<unknown>;
const moves: Move = (ms) => vi.advanceTimersByTimeAsync(ms);

/** Moves the fake time on in 10 ms steps until done() holds; fails, naming what, `deadline` ms of fake time and LATE later. */
export async function until(done: () => boolean, what: string, deadline = 20_000, move = moves): Promise<void> {
  if (done()) return;
  if (deadline <= 0) return untilLate(done, what, move);
  await move(10);
  return until(done, what, deadline - 10, move);
}

/** Looks on, the fake time standing still, until done() holds; fails after LATE real milliseconds. */
async function untilLate(done: () => boolean, what: string, move: Move): Promise<void> {
  const end = vi.getRealSystemTime() + LATE;
  while (vi.getRealSystemTime() < end) {
    // oxlint-disable-next-line no-await-in-loop -- each look comes after what the one before let happen
    await move(0);
    if (done()) return;
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** Records what a promise resolves to or throws, so a test can look without awaiting it. */
export function track<T>(promise: Promise<T>) {
  const result: { settled: boolean; value?: T; error?: unknown } = { settled: false };
  promise.then(
    (value) => Object.assign(result, { settled: true, value }),
    (error: unknown) => Object.assign(result, { settled: true, error })
  );
  return result;
}

/** What a promise resolves to or throws, once it settles; fails, instead of hanging, when it never does. */
export async function settle<T>(promise: Promise<T>, what: string) {
  const result = track(promise);
  await until(() => result.settled, what);
  return result;
}
