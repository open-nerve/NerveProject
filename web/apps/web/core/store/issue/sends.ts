/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";

/**
 * What is on its way by the controls of an owner, a work item or a comment, by its target: the emoji of its reactions,
 * the labels, the people and the modules of its dropdowns, its subscription. A control says so of its target (of) and
 * takes no other press of it meanwhile; a press of any other is taken as it comes, and has its turn from the queue it
 * is sent through. It is kept here, not by the controls: they go as a peek closes, and those drawn as it opens again
 * are to know.
 */
export class Sends {
  /** A target is in it once for each request of it. */
  private readonly out = observable.map<string, readonly string[]>({}, { deep: false });
  of(owner: string): ReadonlySet<string> {
    return new Set(this.out.get(owner));
  }
  /** Sends what the user has pressed; nothing while the target's last press is on its way. */
  async press(owner: string, target: string, request: () => Promise<unknown>): Promise<void> {
    if (!this.of(owner).has(target)) await this.during(owner, [target], request);
  }
  /** Tells of the targets until request is over. Gives request's own promise: whoever waits for it hears no later. */
  during<T>(owner: string, targets: readonly string[], request: () => Promise<T>): Promise<T> {
    runInAction(() => this.out.set(owner, [...(this.out.get(owner) ?? []), ...targets]));
    const over = () => {
      const left = [...(this.out.get(owner) ?? [])];
      for (const target of targets) left.splice(left.indexOf(target), 1);
      runInAction(() => (left.length > 0 ? this.out.set(owner, left) : this.out.delete(owner)));
    };
    const sent = request();
    void sent.then(over, over);
    return sent;
  }
}
