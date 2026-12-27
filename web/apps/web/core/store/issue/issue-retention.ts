/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { runInAction } from "mobx";
import { groupAt, rowParts } from "@/lib/issue-list/paged-groups.counters";
import type { IssueRootStore } from "./root.store";

/** So many more are read before the next look at who needs them, and the latest so many are held whoever does. */
const SPARE = 1000;

/**
 * Which of the work items read are still held: each time SPARE more are, those nobody needs are let go of, with what
 * hangs on them (their comments, links, relations and so on), and are read again as if for the first time. Needed is a
 * work item that
 * - a list kept by its store has a row of;
 * - anything shown follows: an open detail or peek, a parent's name, a result of a search;
 * - nerve has yet to say what it is, or that something is being read of;
 * - is among the last SPARE read, as what a page has just asked for is not shown yet;
 * - is the parent, a sub-work item or a relation of one needed that has been opened, which shows them when next opened.
 * While a change is on its way none is let go of.
 */
export class IssueRetention {
  /** How many the last look left. */
  private left = SPARE;
  private due = false;
  constructor(private readonly root: IssueRootStore) {}
  /** A work item has been read. */
  read(): void {
    if (this.due || this.root.issues.size <= this.left + SPARE) return;
    this.due = true;
    // Past the read's own turn, at whose end its list has its rows.
    setTimeout(() => {
      this.due = false;
      if (this.root.active && !this.root.writes.busy) this.letGo();
    });
  }
  private letGo(): void {
    const { issues, verification, registeredLists, issueDetail } = this.root;
    const held = issues.latest();
    const hanging = this.root.resourcesByIssue();
    const needed = new Set(held.slice(0, SPARE));
    for (const { reconciled } of registeredLists)
      for (const part of reconciled.value ? rowParts(reconciled.value) : [])
        for (const row of groupAt(reconciled.value!, part)?.rows ?? []) needed.add(row.id);
    for (const id of held)
      if (issues.isFollowed(id) || verification.concerns(id) || hanging.get(id)?.some(({ loading }) => loading))
        needed.add(id);
    // A set is gone through to its end, with what is added on the way.
    for (const id of needed) {
      if (!hanging.has(id)) continue;
      const parent = issues.held(id)?.parent_id;
      const others = [
        ...(parent ? [parent] : []),
        ...(issueDetail.subIssues.subIssuesByIssueId(id) ?? []),
        ...(issueDetail.relation.getRelationRows(id) ?? []).map((row) => row.targetId),
      ];
      for (const other of others) needed.add(other);
    }
    const unneeded = new Set(held.filter((id) => !needed.has(id)));
    runInAction(() => {
      for (const id of unneeded) for (const resource of hanging.get(id) ?? []) resource.dispose();
      issues.forget(unneeded);
    });
    this.left = issues.size;
  }
}
