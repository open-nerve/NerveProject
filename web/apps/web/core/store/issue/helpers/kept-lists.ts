/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observable, runInAction } from "mobx";
import type { IssueListBinding } from "./issue-list-binding";

/** How many lists a store keeps beside the one in use. */
const BEFORE = 2;

/**
 * The lists a store keeps, by what each is of: the one in use and those used just before it, which a page opened again
 * shows at once. One used longer ago is let go, as every list kept is counted into at each write and marked at each read.
 */
export class KeptLists {
  /** The latest used last. */
  private readonly lists = observable.map<string, IssueListBinding>({}, { deep: false });
  get(key: string): IssueListBinding | undefined {
    return this.lists.get(key);
  }
  /** The list of the key, made unless it is kept: the one in use from now on. */
  use(key: string, make: () => IssueListBinding): IssueListBinding {
    const list = this.lists.get(key) ?? make();
    runInAction(() => {
      this.lists.delete(key);
      this.lists.set(key, list);
      for (const [old, unused] of [...this.lists].slice(0, -1 - BEFORE)) {
        this.lists.delete(old);
        unused.release();
      }
    });
    return list;
  }
}
