/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { TFilterConditionNode, TFilterValue, TWorkItemFilterProperty } from "@nerve/types";
import { toFilterArray } from "@nerve/utils";
import { useCycles } from "@/hooks/store/use-cycles";
import { useModules } from "@/hooks/store/use-modules";
import { useProject } from "@/hooks/store/use-project";
import { usePlanningNames } from "@/hooks/use-planning-names";
import { useUnchanged } from "@/hooks/use-unchanged";
import { listWordOn } from "@/lib/planning-switch";

/** A condition of a list's filter: the values it holds of a cycle or a module stay options, by their names. */
export type TPlanningFilterCondition = TFilterConditionNode<TWorkItemFilterProperty, TFilterValue>;

type Props = {
  workspaceSlug: string;
  /** The page's project, which the filters' wrapper gives (the route's); none on a page of many projects. */
  projectId: string | undefined;
  /** The filter's conditions: those saved and those applied since. */
  conditions: readonly TPlanningFilterCondition[];
};

/** The ids a property's conditions hold, None aside. */
const heldBy = (conditions: readonly TPlanningFilterCondition[], property: TWorkItemFilterProperty): string[] =>
  conditions
    .filter((condition) => condition.property === property)
    .flatMap((condition) => toFilterArray(condition.value).map(String))
    .filter((value) => value !== "none");

/**
 * A filter's values of a domain (P7b spec 2.6, R7): the project's that are not archived, ended ones too (a filter may
 * name any of them, unlike a work item's dropdown), in nerve's order; then those the conditions hold that its list does
 * not give, as the store names them: the archived ones in its archive's order, then any other (created since). Held,
 * they are picked; no other archived one is offered. A held value the store cannot name is none: its condition shows
 * it unavailable.
 */
function filterValues<T>(
  listed: readonly string[] | undefined,
  archived: readonly string[] | undefined,
  held: readonly string[],
  valueOf: (id: string) => T | undefined
): T[] {
  const kept = held.filter((id) => !listed?.includes(id));
  const ids = new Set([...(listed ?? []), ...(archived ?? []).filter((id) => kept.includes(id)), ...kept]);
  return [...ids].flatMap((id) => {
    const value = valueOf(id);
    return value ? [value] : [];
  });
}

/**
 * The values of the filters of a project's list by a work item's cycle and by its modules (P7b spec 2.6, R7, R8), and
 * whether its list offers each: while the project has the domain turned on (listWordOn) and the store holds its list.
 * The list is the one the project's wrapper reads, by the key every page shares, while the domain is on
 * (use-project-fetch.ts), as the labels', states' and members' filters take theirs: the filters read none of their own
 * as a page mounts. The values the conditions hold are named through usePlanningNames, which reads the project's
 * archive for an archived one (its list first, by that key, while the store has none), nothing while the domain is
 * off. An applied condition shows whatever the page offers and the switch says (they decide "add filter" alone): its
 * values by the names the store has, else as unavailable, and removable; nerve answers the list by it either way (R8).
 */
export function usePlanningFilterValues({ workspaceSlug, projectId, conditions }: Props) {
  // store hooks
  const { getProjectById } = useProject();
  const { getProjectCycleIds, getArchivedCycleIds, getCycleById } = useCycles();
  const { getProjectModuleIds, getArchivedModuleIds, getModuleById } = useModules();
  // the names of the values held
  const heldCycles = heldBy(conditions, "cycle_id");
  const heldModules = heldBy(conditions, "module_id");
  usePlanningNames(workspaceSlug, projectId, "cycles", heldCycles);
  usePlanningNames(workspaceSlug, projectId, "modules", heldModules);
  // derived values
  const project = getProjectById(projectId);
  const listedCycles = getProjectCycleIds(projectId);
  const listedModules = getProjectModuleIds(projectId);
  return {
    cycles: useUnchanged(filterValues(listedCycles, getArchivedCycleIds(projectId), heldCycles, getCycleById)),
    cyclesOffered: listWordOn(project, "cycle_id") && listedCycles !== undefined,
    modules: useUnchanged(filterValues(listedModules, getArchivedModuleIds(projectId), heldModules, getModuleById)),
    modulesOffered: listWordOn(project, "module_id") && listedModules !== undefined,
  };
}
