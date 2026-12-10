/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { orderBy } from "lodash-es";
import { computedFn } from "mobx-utils";
import type { Project } from "@nerve/api-client";
// lib
import { joinedAndUnarchived } from "@/lib/project-scope";
import type { ReconciledByKey } from "@/lib/reconciled";

/** An entity of a project, which its id names: a state, a label. */
type OfAProject = { id: string; project_id: string };

/**
 * A project's entities as a store holds them twice (the state and the label stores): each project's own list, by its
 * id, and each workspace's catalog, by its id, of its projects the caller is a member of, unarchived. A project's
 * entities are its own list or its part of the catalog when the catalog lists it (joinedAndUnarchived: the catalog
 * leaves out any other project, which has them all the same), of the two the one nerve answered last (v0 design 7.7;
 * M8 P5 spec §2.9, R7); none once the project store no longer gives the project.
 */
export class ProjectCopies<T extends OfAProject> {
  private readonly projects: ReconciledByKey<T[]>;
  private readonly workspaces: ReconciledByKey<T[]>;
  /** The project as the caller sees it, by the project store (ProjectStore.getProjectById). */
  private readonly projectOf: (projectId: string | null | undefined) => Project | undefined;

  constructor(
    projects: ReconciledByKey<T[]>,
    workspaces: ReconciledByKey<T[]>,
    projectOf: (projectId: string | null | undefined) => Project | undefined
  ) {
    this.projects = projects;
    this.workspaces = workspaces;
    this.projectOf = projectOf;
  }

  /** The project's list nerve answered last; undefined until either is fetched, or once the project store drops it. */
  newest(projectId: string | null | undefined): T[] | undefined {
    return this.listsOf(projectId)[0];
  }

  /**
   * Every entity the lists hold, by id, in the order they hold them (the catalogs', then the projects' lists): each as
   * the newest of its project's lists that has it gives it, so as newest gives it while that list has it. Each
   * project's lists are read once, whatever the number of its entities.
   */
  byId(): Record<string, T> {
    const held = [...this.workspaces.values(), ...this.projects.values()].flat();
    const shown = new Map(
      [...new Set(held.map((entity) => entity.project_id))].map(
        (projectId) => [projectId, this.newestById(projectId)] as const
      )
    );
    return Object.fromEntries(
      held.flatMap((entity) => {
        const copy = shown.get(entity.project_id)?.get(entity.id);
        return copy ? [[entity.id, copy]] : [];
      })
    );
  }

  /** The project's entities by id, each from the newest of its lists that has it: of two, the first listsOf gives. */
  private newestById(projectId: string): Map<string, T> {
    return new Map(
      this.listsOf(projectId)
        .flat()
        .toReversed()
        .map((entity) => [entity.id, entity] as const)
    );
  }

  /** The project's lists held, the one nerve answered last first: its own, and its part of the catalog (see above). */
  private listsOf = computedFn((projectId: string | null | undefined): T[][] => {
    const project = this.projectOf(projectId);
    if (!project) return [];
    const catalog = joinedAndUnarchived(project) ? this.workspaces.get(project.workspace_id) : undefined;
    const lists = [
      { held: this.projects.get(project.id), answeredAt: this.projects.answeredAt(project.id) },
      {
        held: catalog?.filter((entity) => entity.project_id === project.id),
        answeredAt: this.workspaces.answeredAt(project.workspace_id),
      },
    ];
    return orderBy(lists, "answeredAt", "desc").flatMap(({ held }) => (held ? [held] : []));
  });
}
