/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A stand-in for api-client.ts, for the tests of what checks the tab's session (in-session.ts, and the pages that
// follow a change with it): a test file mocks that module with this one,
// vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab")), moves the tab from one session to another,
// and has nerve settle a change when it says (heldChange).

import { gate } from "./fake-browser";
import type { SessionState } from "./token-manager";

const listeners = new Set<() => void>();

/** The token manager, as far as the session's check and the components read it: the tab's session, and its changes. */
export const tokenManager = {
  state: { status: "signed-in", loginId: "x" } as SessionState,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

/** The tab is in this session from now on, and those who follow it hear so. */
function moveTo(loginId: string) {
  tokenManager.state = { status: "signed-in", loginId };
  for (const listener of listeners) listener();
}

/** Puts the tab in a session of its own, as a test starts: signed in, as login x. */
export const signedIn = () => moveTo("x");

/** Another tab signs another account in, and this one follows it: a change sent before is the previous session's. */
export const switchAccount = () => moveTo(`${tokenManager.state.loginId ?? ""}+`);

/** A change sent to nerve, and the two ways the test settles it: nerve answers it, or refuses it. */
export type HeldChange<T> = { sent: Promise<T>; answer: (value: T) => void; refuse: (error: unknown) => void };

/** A change nerve settles when the test says (a store's change, as a page's test mocks it): fake-browser.ts's gate. */
export function heldChange<T>(): HeldChange<T> {
  const { promise, open, fail } = gate<T>();
  return { sent: promise, answer: open, refuse: fail };
}

/**
 * The ways a change settles, for it.each: answered with answer, or refused; mostly a change sent before the tab
 * switched, which settles after it. A page that gives back nerve's answer is tested with an answer it would give, so
 * that giving one back after the switch fails the test.
 */
export function lateSettlingsAnswering<T>(answer: T) {
  return [
    { settles: "is answered", settle: (change: HeldChange<T>) => change.answer(answer) },
    { settles: "is refused", settle: (change: HeldChange<T>) => change.refuse(new Error("refused")) },
  ];
}

/** The ways a change settles, answered with nothing: for a page that gives back nothing of nerve's answer. */
export const lateSettlings = lateSettlingsAnswering(undefined);

/**
 * Resolves once a page has followed a change that settled: what it does then runs in promises' steps, and a timer's
 * turn comes after them all.
 */
export function pageSettled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Watches work of a page that must wait for something the test holds (a follow-up of a change): the function returned
 * tells whether promise has settled yet, resolved or rejected.
 */
export function settledYet(promise: Promise<unknown>): () => boolean {
  let settled = false;
  const settle = () => {
    settled = true;
  };
  void promise.then(settle, settle);
  return () => settled;
}
