/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Group, PagedGroups } from "./paged-groups";
import type { GroupsDraft } from "./paged-groups.draft";
import { pageEvidence, type CounterEvidence, type RowEvidence } from "./paged-groups.evidence";
import { counterKey, type CounterRef, type PagePart } from "./paged-groups.refs";

/** The group, or the cell of a lane, that part names. */
export function groupAt(value: PagedGroups, part: PagePart): Group | undefined {
  const group = value.groups.get(part.group);
  return part.subgroup === undefined ? group : group?.subgroups?.get(part.subgroup);
}
/** The parts that have rows of their own: the groups, or the cells of those divided into lanes. */
export function rowParts(value: PagedGroups): PagePart[] {
  return [...value.groups].flatMap(([group, data]) =>
    data.subgroups ? [...data.subgroups.keys()].map((subgroup) => ({ group, subgroup })) : [{ group }]
  );
}

/** Every counter that the value has. */
export function counters(value: PagedGroups): CounterRef[] {
  const refs: CounterRef[] = [{ kind: "outer" }];
  for (const [group, data] of value.groups) {
    refs.push({ kind: "group", group });
    for (const subgroup of data.subgroups?.keys() ?? []) refs.push({ kind: "cell", group, subgroup });
  }
  for (const subgroup of value.subgroupTotals?.keys() ?? []) refs.push({ kind: "subgroup", subgroup });
  return refs;
}
/** What the counter says; none for one that the value does not have. */
export function counterValue(value: PagedGroups, ref: CounterRef): number {
  switch (ref.kind) {
    case "outer":
      return value.total;
    case "subgroup":
      return value.subgroupTotals?.get(ref.subgroup) ?? 0;
    case "group":
    case "cell":
      return groupAt(value, ref)?.total ?? 0;
  }
}
export function checkedTotal(total: number): number {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Unsafe page count");
  return total;
}
export function setCounter(draft: GroupsDraft, ref: CounterRef, total: number) {
  checkedTotal(total);
  switch (ref.kind) {
    case "outer":
      draft.value.total = total;
      break;
    case "subgroup":
      draft.subgroupTotals.set(ref.subgroup, total);
      break;
    case "group":
    case "cell":
      // A group whose count stays the same is not copied for it.
      if (groupAt(draft.value, ref)?.total !== total) draft.group(ref).total = total;
      break;
    default:
      ref satisfies never;
  }
}

/** The parts whose rows the counter counts. */
export function counterParts(value: PagedGroups, ref: CounterRef): PagePart[] {
  switch (ref.kind) {
    case "outer":
      return rowParts(value);
    case "subgroup":
      return rowParts(value).filter((part) => part.subgroup === ref.subgroup);
    case "group": {
      const { group } = ref;
      const cells = value.groups.get(group)?.subgroups;
      return cells ? [...cells.keys()].map((subgroup) => ({ group, subgroup })) : [{ group }];
    }
    case "cell":
      return [{ group: ref.group, subgroup: ref.subgroup }];
  }
}
export function counterRows(value: PagedGroups, ref: CounterRef): RowEvidence {
  const groups = counterParts(value, ref).map((part) => groupAt(value, part));
  return Object.freeze({
    rows: Object.freeze(groups.flatMap((group) => group?.rows ?? [])),
    // A page of one part has the whole list's count too, and no row of the others.
    complete:
      !(value.read?.part && ref.kind === "outer") && groups.every((group) => !group || group.nextCursor === null),
  });
}
/**
 * What each counter of the value was counted by. One that the value says nothing of yet was counted by the rows it holds
 * now and by the read it came with; what that read gave is one for all the counters it set, never a copy for each.
 */
export function counterSources(value: PagedGroups): (ref: CounterRef) => CounterEvidence {
  const sourceID = value.read?.sourceID ?? 0;
  const read = value.counterEvidence
    ? [...value.counterEvidence.values()].find((source) => source.sourceID === sourceID)?.read
    : value.read && pageEvidence({ ...value, read: value.read });
  return (ref) =>
    value.counterEvidence?.get(counterKey(ref)) ?? {
      sourceID,
      held: counterRows(value, ref),
      read,
      confirmed: new Map(),
    };
}
