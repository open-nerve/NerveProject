/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// A stand-in for api-client.ts in every test (fake-environment.ts puts it in its place): the tab's session, signed in as
// login x as each test starts, which the test moves to another, and whoever follows the session hears; and a change
// nerve settles when the test says (heldChange). A test of what api-client.ts itself does takes the real one back
// (vi.unmock); one of signing in or out stands in for the token manager itself.

import { gate } from "./fake-browser";
import type { SessionState, TokenManager } from "./token-manager";

let state: SessionState = { status: "signed-in", loginId: "x" };
const listeners = new Set<() => void>();

/** The token manager as far as the pages and the stores read it: the tab's session, decided, and its changes. */
export const tokenManager: Pick<TokenManager, "state" | "subscribe" | "start"> = {
  get state() {
    return state;
  },
  subscribe: (listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  start: async () => {},
};

/** The client of the operations that need no token: no test here sends one. */
export const publicClient = {};

/** api-client.ts whose token manager has these operations too, as their test gives them: a sign-out, a session's end. */
export const tabWith = (operations: Partial<Record<keyof TokenManager, unknown>>) => ({
  publicClient,
  tokenManager: Object.assign(tokenManager, operations),
});

/** The tab's session is this from now on, and those who follow it hear so. */
export function sessionIs(next: SessionState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** The tab is signed in, as login loginId. */
export const signedIn = (loginId = "x") => sessionIs({ status: "signed-in", loginId });

/** Another tab signs another account in, and this one follows it: a change sent before is the previous session's. */
export const switchAccount = () => signedIn(`${state.loginId ?? ""}+`);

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
