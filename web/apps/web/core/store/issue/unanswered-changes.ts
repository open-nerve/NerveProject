/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";

/**
 * The changes the user has made that nerve has yet to answer: those on their way, and those that wait for their turn.
 * They go on wherever he goes in the app, but end with the page and with the session, which wait for them, or ask first
 * (the KeptInput of components/issues/unanswered-changes-guard.tsx).
 */
export class UnansweredChanges {
  private readonly changes = observable.set<symbol>();
  /** Nothing of them waits for the user. */
  readonly held = false;
  get saving(): boolean {
    return this.changes.size > 0;
  }
  /**
   * Counts a change from its making until it is over, or until it says that nerve has answered it: what is read again
   * after that saves nothing more.
   */
  async count<T>(change: (answered: () => void) => Promise<T>): Promise<T> {
    const own = Symbol("change");
    const answered = () => runInAction(() => void this.changes.delete(own));
    runInAction(() => void this.changes.add(own));
    try {
      return await change(answered);
    } finally {
      answered();
    }
  }
}
