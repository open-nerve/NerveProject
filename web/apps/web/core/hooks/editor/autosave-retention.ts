/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, runInAction } from "mobx";
/**
 * Whom an input nerve does not hold waits for: nerve, while a save of it is out or will still go by itself, at the
 * latest as its body ends; the user, when only he can have it saved, or give it up.
 */
export type AutosaveWait = "nerve" | "user";
/** Input only: never retain a prepared write, timer, request, owner DTO or authorization. */
export type AutosaveSnapshot<T> = {
  value: T;
  confirmed: T;
  revision: number;
  attempted: number;
  dirty: boolean;
  failure?: { error: unknown };
  /** None once nerve holds the value. */
  waitsFor?: AutosaveWait;
};
/** How a write ended: the input sent and the revision it was, and what nerve stored it as or why it refused it. */
export type AutosaveOutcome<T> = { input: T; revision: number } & ({ stored: T } | { error: unknown });
/**
 * The writes of one input. The bodies that draw the input one after another share it: the one that sent a write may be
 * withdrawn before nerve answers, and the answer is then for the one drawn since, or the next. Inputs and outcomes
 * only, as the snapshot: never a request.
 */
export class AutosaveWrites<T> {
  private unanswered = 0;
  private listener?: (outcome: AutosaveOutcome<T>) => void;
  /** Outcomes that came while no body was drawn, for the next. */
  private readonly missed = observable.array<AutosaveOutcome<T>>([], { deep: false });
  constructor() {
    makeObservable<AutosaveWrites<T>, "unanswered">(this, { unanswered: observable });
  }
  /** Whether nerve has yet to answer one. */
  get out(): boolean {
    return this.unanswered > 0;
  }
  /** How the last one ended, when no body has been drawn to hear it. */
  get unheard(): AutosaveOutcome<T> | undefined {
    return this.out ? undefined : this.missed.at(-1);
  }
  async send(input: T, revision: number, request: () => Promise<T>): Promise<void> {
    runInAction(() => {
      this.unanswered += 1;
    });
    let outcome: AutosaveOutcome<T>;
    try {
      outcome = { input, revision, stored: await request() };
    } catch (error) {
      outcome = { input, revision, error };
    }
    runInAction(() => {
      this.unanswered -= 1;
      if (!this.listener) this.missed.push(outcome);
    });
    this.listener?.(outcome);
  }
  /** Tells the body drawn now how each write ends, until it calls the function returned. */
  listen(listener: (outcome: AutosaveOutcome<T>) => void): () => void {
    this.listener = listener;
    for (const outcome of runInAction(() => this.missed.splice(0))) listener(outcome);
    return () => {
      if (this.listener === listener) this.listener = undefined;
    };
  }
  /**
   * No body draws the input any more: tells how the last write ends, whether it is out now or is sent after this, as a
   * body sends its last edit while it ends. How an earlier one ends does not say whether nerve has the input.
   */
  tellLast(listener: (outcome: AutosaveOutcome<T>) => void): void {
    this.listener = (outcome) => {
      if (!this.out) listener(outcome);
    };
  }
}
export interface AutosaveRetention<T> {
  read(): AutosaveSnapshot<T> | undefined;
  store(snapshot: AutosaveSnapshot<T>): void;
  readonly writes: AutosaveWrites<T>;
  readonly canFlushOnUnmount: boolean;
}
