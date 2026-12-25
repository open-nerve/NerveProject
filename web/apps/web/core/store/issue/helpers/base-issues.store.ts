/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueCreate, IssueDetail } from "@nerve/api-client";
import { makeObservable, observable, runInAction } from "mobx";
import type { TLoader, IssueChange } from "@nerve/types";
import type { Group } from "@/lib/paged-groups";
import { groupTotal, laneTotal } from "@/lib/paged-groups.totals";
import type { IssueListOptions } from "@/lib/issue-filters";
import { issueMembership } from "@/lib/issue-membership";
import type { Outcomes } from "@/lib/settle-each";
import { changeBody } from "../issue-write-fields";
import type { IssueDrop } from "../issue-writes";
import type { IIssueRootStore } from "../root.store";
import type { IBaseIssueFilterStore } from "./issue-filter-helper.store";
import { IssueListBinding } from "./issue-list-binding";
import type { IssueListScope } from "./issue-list-read";
import { KeptLists } from "./kept-lists";

const sortMidpoint = (a: number, b: number): number => {
  const sum = a + b;
  // Finite neighbors can overflow their sum; keep sum-first precision for subnormal values.
  return Number.isFinite(sum) ? sum / 2 : a / 2 + b / 2;
};

/**
 * The layout's selection; each query has its own registered reconciliation value, kept while it is of late use
 * (KeptLists). The page's filter store is held for the page's own queries; the base reads nothing of it.
 */
export class BaseIssuesStore<TFilter = IBaseIssueFilterStore> {
  private readonly lists = new KeptLists();
  currentList: IssueListBinding | undefined;
  protected options: IssueListOptions | undefined;
  constructor(
    readonly rootIssueStore: IIssueRootStore,
    readonly issueFilterStore: TFilter
  ) {
    makeObservable(this, { currentList: observable.ref });
  }
  protected select(scope: IssueListScope, options: IssueListOptions): IssueListBinding {
    const list = this.lists.use(
      JSON.stringify(scope),
      () => new IssueListBinding(this.rootIssueStore, structuredClone(scope))
    );
    this.options = options;
    runInAction(() => {
      this.currentList = list;
    });
    return list;
  }
  get groups(): ReadonlyMap<string, Group> | undefined {
    return this.currentList?.value?.groups;
  }
  get total(): number | undefined {
    return this.currentList?.total;
  }
  getIssueIds = (group = "", subgroup?: string): string[] | undefined =>
    this.currentList
      ?.group(group, subgroup)
      ?.rows.filter((row) => !!this.rootIssueStore.issues.getIssueById(row.id))
      .map((row) => row.id);
  getGroupIssueCount = (group?: string, subgroup?: string, cumulative = false): number | undefined => {
    const list = this.currentList;
    if (!list?.value) return undefined;
    const { query } = list.scope;
    if (cumulative && subgroup !== undefined) return laneTotal(list.value, subgroup, query);
    const held = list.group(group, subgroup);
    return held && groupTotal(held, query);
  };
  getPaginationData = (group?: string, subgroup?: string): Group | undefined =>
    this.currentList?.group(group, subgroup);
  getIssueLoader = (group?: string, subgroup?: string): TLoader =>
    this.currentList?.loader(group === undefined ? undefined : { group, subgroup });
  createIssue = (slug: string, project: string, body: IssueCreate): Promise<IssueDetail> =>
    this.rootIssueStore.writes.createIssue(this.rootIssueStore.scope(slug, project), body);
  /** A change of a work item, its modules applied in its turn to the set it then holds (P7a spec 2.2). */
  updateIssue = async (slug: string, project: string, id: string, change: IssueChange): Promise<void> => {
    await this.rootIssueStore.writes.changeIssue(id, change, this.rootIssueStore.scope(slug, project));
  };
  /** The same change of each of the work items, and each one's outcome (IssueWrites.changeEach). */
  updateEach = async (slug: string, project: string, ids: readonly string[], change: IssueChange): Promise<Outcomes> =>
    this.rootIssueStore.writes.changeEach(ids, change, this.rootIssueStore.scope(slug, project));
  /**
   * A drop of a work item: its change, made in the write's turn from the work item then held, its modules applied to
   * the set it then holds (changeBody; P7b spec 2.7, R3), and its order among the drop's neighbors then (M4).
   */
  dropIssue = async (
    slug: string,
    project: string,
    id: string,
    makeChange: (held: Issue) => IssueChange,
    drop: IssueDrop
  ): Promise<void> => {
    const binding = this.currentList;
    if (!binding) return;
    const location = { ...drop, binding };
    await this.rootIssueStore.writes.updateIssue(
      id,
      (held) => {
        if (!binding.value) throw new Error("Drop source requires a current list read");
        const body = changeBody(makeChange(held), held);
        // Calendar uses its date query; a day move does not reorder the issue.
        if (binding.scope.query.group_by === "target_date") return body;
        const group = binding.group(location.group, location.subgroup);
        const legal = (neighborID: string | undefined) => {
          if (!neighborID || neighborID === id) return undefined;
          const neighbor = this.rootIssueStore.issues.getIssueById(neighborID);
          if (!neighbor) {
            // A hidden/unverified entity is not evidence of an empty destination; a tombstone is.
            if (this.rootIssueStore.issues.held(neighborID)) throw new Error("Drop neighbor requires verification");
            return undefined;
          }
          const part =
            location.subgroup === undefined
              ? { kind: "group" as const, group: location.group }
              : { kind: "cell" as const, group: location.group, subgroup: location.subgroup };
          const membership = issueMembership(neighbor, binding.context, part);
          if (membership !== undefined) return membership ? neighbor : undefined;
          // Unknown relations cannot be synthesized from Issue fields. A row of the last read under this immutable query
          // is server evidence of them, whatever is read again since; that there is none is evidence of nothing.
          if (group?.rows.some((row) => row.id === neighborID)) return neighbor;
          throw new Error("Drop neighbor requires a current list read");
        };
        const neighbors = () =>
          (group?.rows ?? [])
            .map((row) => legal(row.id))
            .filter((issue): issue is Issue => !!issue)
            .toSorted((a, b) => a.sort_order - b.sort_order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        let before = legal(location.beforeId);
        let after = legal(location.afterId);
        if (!before && !after) {
          if (location.beforeId && !location.afterId) before = neighbors()[0];
          else after = neighbors().at(-1);
        } else if (!before && location.beforeId && after) {
          before = neighbors().find((item) => item.sort_order > after!.sort_order);
        } else if (!after && location.afterId && before) {
          after = neighbors().findLast((item) => item.sort_order < before!.sort_order);
        }
        body.sort_order =
          before && after
            ? sortMidpoint(before.sort_order, after.sort_order)
            : before
              ? before.sort_order - 65535
              : after
                ? after.sort_order + 65535
                : 65535;
        return body;
      },
      location,
      this.rootIssueStore.scope(slug, project)
    );
  };
  removeIssue = (slug: string, project: string, id: string): Promise<void> =>
    this.rootIssueStore.writes.deleteIssue(id, this.rootIssueStore.scope(slug, project));
  archiveIssue = async (slug: string, project: string, id: string): Promise<void> => {
    await this.rootIssueStore.writes.archiveIssue(id, this.rootIssueStore.scope(slug, project));
  };
  restoreIssue = async (slug: string, project: string, id: string): Promise<void> => {
    await this.rootIssueStore.writes.unarchiveIssue(id, this.rootIssueStore.scope(slug, project));
  };
}
