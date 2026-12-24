/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
/** Input only: never retain a prepared write, timer, request, owner DTO or authorization. */
export type AutosaveSnapshot<T> = {
  value: T;
  confirmed: T;
  revision: number;
  attempted: number;
  dirty: boolean;
  failure?: { error: unknown };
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
  private readonly missed: AutosaveOutcome<T>[] = [];
  /** Whether nerve has yet to answer one. */
  get out(): boolean {
    return this.unanswered > 0;
  }
  async send(input: T, revision: number, request: () => Promise<T>): Promise<void> {
    this.unanswered += 1;
    let outcome: AutosaveOutcome<T>;
    try {
      outcome = { input, revision, stored: await request() };
    } catch (error) {
      outcome = { input, revision, error };
    }
    this.unanswered -= 1;
    if (this.listener) this.listener(outcome);
    else this.missed.push(outcome);
  }
  /** Tells the body drawn now how each write ends, until it calls the function returned. */
  listen(listener: (outcome: AutosaveOutcome<T>) => void): () => void {
    this.listener = listener;
    for (const outcome of this.missed.splice(0)) listener(outcome);
    return () => {
      if (this.listener === listener) this.listener = undefined;
    };
  }
}
export interface AutosaveRetention<T> {
  read(): AutosaveSnapshot<T> | undefined;
  store(snapshot: AutosaveSnapshot<T>): void;
  readonly writes: AutosaveWrites<T>;
  readonly canFlushOnUnmount: boolean;
}
