/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";

const NONE: ReadonlySet<string> = new Set();

/**
 * What is on its way by the controls of an owner, a work item or a comment, by its target: the emoji of its reactions,
 * the labels it has. A target takes no other press until its own is over, and says so (of); a press of any other is
 * taken as it comes, and has its turn from the queue it is sent through. It is kept here, not by the controls: they go
 * as a peek closes, and those drawn as it opens again are to know.
 */
export class Sends {
  private readonly out = observable.map<string, ReadonlySet<string>>({}, { deep: false });
  of(owner: string): ReadonlySet<string> {
    return this.out.get(owner) ?? NONE;
  }
  async send(owner: string, target: string, request: () => Promise<unknown>): Promise<void> {
    if (this.of(owner).has(target)) return;
    runInAction(() => this.out.set(owner, new Set([...this.of(owner), target])));
    try {
      await request();
    } finally {
      const others = new Set([...this.of(owner)].filter((other) => other !== target));
      runInAction(() => (others.size > 0 ? this.out.set(owner, others) : this.out.delete(owner)));
    }
  }
}
