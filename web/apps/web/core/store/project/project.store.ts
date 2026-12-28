/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { action, computed, makeObservable } from "mobx";
import { computedFn } from "mobx-utils";
// nerve imports
import type { ApiClient, IdentifierAvailability, Project, ProjectCreate, ProjectUpdate } from "@nerve/api-client";
import type { TLoader } from "@nerve/types";
import { orderProjects, projectMatches, shouldFilterProject } from "@nerve/utils";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import { placeAt } from "@/lib/place-between";
import type { Change } from "@/lib/reconciled";
import { startOfToday } from "@/lib/today";
import type { WorkspaceRef } from "@/lib/workspace-ref";
// services
import { ProjectPreferencesService } from "@/services/project/project-preferences.service";
import { ProjectsService } from "@/services/project/projects.service";
// store
import type { RootStore } from "../root.store";
import type { ProjectRef } from "./project-facts";
import { ProjectFacts } from "./project-facts";
import type { IProjectFilterStore } from "./project-filter.store";

/** A field of a project that is on or off, as nerve's ProjectUpdate changes it: a feature, the guests' view. */
export type ProjectToggleField = {
  [K in keyof ProjectUpdate]-?: Exclude<ProjectUpdate[K], undefined> extends boolean ? K : never;
}[keyof ProjectUpdate];
/**
 * nerve's gap between the places of the caller's sidebar: a project he is made a member of goes this far before his
 * first (M3 design 3.18).
 */
const SIDEBAR_STEP = 10000;

export interface IProjectStore {
  // computed
  /** "init-loader" until the current workspace's projects are fetched, then "loaded". */
  loader: TLoader;
  /** The current workspace's projects that are not archived, in nerve's order; undefined until fetched. */
  workspaceProjectIds: string[] | undefined;
  /** The current workspace's projects, the archived ones last, of the lists fetched. */
  totalProjectIds: string[] | undefined;
  /** The projects page's projects, by its filters and its order; undefined until both lists are fetched. */
  filteredProjectIds: string[] | undefined;
  /** The current workspace's projects the caller is a member of, not archived, by their place in his sidebar. */
  joinedProjectIds: string[];
  /** The projects of the workspace that the caller is a member of, not archived, in his sidebar's order. */
  joinedProjectIdsOf: (workspaceId: string | undefined) => string[];
  // computed actions
  getProjectById: (projectId: string | undefined | null) => Project | undefined;
  answeredAtOf: (projectId: string) => number;
  knownProjectIds: (workspaceId: string) => string[];
  unarchivedProjectIdsOf: (workspaceId?: string) => string[] | undefined;
  getProjectIdentifierById: (projectId: string | undefined | null) => string | undefined;
  getProjectByIdentifier: (projectIdentifier: string) => Project | undefined;
  // fetch actions
  fetchProjects: (workspace: WorkspaceRef) => Promise<Project[] | undefined>;
  fetchArchivedProjects: (workspace: WorkspaceRef) => Promise<Project[] | undefined>;
  fetchProject: (projectId: string) => Promise<Project | null | undefined>;
  ensureProject: (workspaceId: string, projectId: string) => Promise<void>;
  checkProjectIdentifier: (workspaceSlug: string, identifier: string) => Promise<IdentifierAvailability>;
  // changes
  createProject: (workspaceSlug: string, data: ProjectCreate) => Promise<Project>;
  updateProject: (projectId: string, data: ProjectUpdate) => Promise<Project>;
  toggleProject: (projectId: string, field: ProjectToggleField) => Promise<Project>;
  toggleAutoArchive: (projectId: string) => Promise<Project>;
  deleteProject: (project: ProjectRef) => Promise<void>;
  archiveProject: (projectId: string) => Promise<Project>;
  restoreProject: (projectId: string) => Promise<Project>;
  joinProject: (projectId: string) => Promise<Project>;
  leaveProject: (project: ProjectRef) => Promise<void>;
  updateProjectSortOrder: (project: ProjectRef, droppedOnId: string, at: "before" | "after") => Promise<void>;
  /** Confirm an asynchronous change only while its original project facts remain current, including across recovery. */
  withCurrentProject: <T>(projectId: string, send: () => Promise<T>, confirm: (result: T) => void) => Promise<T>;
  confirmProject: (project: ProjectRef, change: Change<Project>) => void;
}

/**
 * The projects the caller sees, each as he sees it (M3 design 3.19, 7.3): two lists for each workspace, by its id,
 * the archived projects and the others, and each project's own read, by its id, which the project's pages fetch. Which
 * of nerve's answers holds is ProjectFacts'; here are the requests, and what the pages show of them. What the store
 * holds of a workspace he is no longer a member of, it no longer gives (v0 design 7.7). Its services send with the
 * session's client; changes go one at a time and the store writes nerve's answers (7.7); fetches do not queue.
 */
export class ProjectStore implements IProjectStore {
  private readonly facts: ProjectFacts;
  // services
  private readonly service: ProjectsService;
  private readonly preferences: ProjectPreferencesService;
  /** The changes of the projects, sent one at a time. */
  private readonly changes = oneAtATime();
  // stores
  private readonly rootStore: RootStore;
  /** The projects page's filters, by which filteredProjectIds picks and orders. */
  private readonly filters: IProjectFilterStore;

  constructor(_rootStore: RootStore, filters: IProjectFilterStore, api: ApiClient) {
    makeObservable<ProjectStore, "currentLists">(this, {
      // computed
      currentLists: computed,
      loader: computed,
      workspaceProjectIds: computed,
      totalProjectIds: computed,
      filteredProjectIds: computed,
      joinedProjectIds: computed,
      // actions
      fetchProjects: action,
      fetchArchivedProjects: action,
      fetchProject: action,
      createProject: action,
      updateProject: action,
      toggleProject: action,
      toggleAutoArchive: action,
      deleteProject: action,
      archiveProject: action,
      restoreProject: action,
      joinProject: action,
      leaveProject: action,
      updateProjectSortOrder: action,
    });
    this.rootStore = _rootStore;
    this.facts = new ProjectFacts(() => _rootStore.workspaceRoot.workspaces ?? []);
    this.filters = filters;
    this.service = new ProjectsService(api);
    this.preferences = new ProjectPreferencesService(api);
  }

  /** The current workspace's two lists, each undefined until fetched. */
  private get currentLists() {
    const id = this.rootStore.workspaceRoot.currentWorkspace?.id;
    return { unarchived: this.facts.directory(id, false), archived: this.facts.directory(id, true) };
  }

  get loader(): TLoader {
    return this.workspaceProjectIds === undefined ? "init-loader" : "loaded";
  }

  get workspaceProjectIds() {
    return this.unarchivedProjectIdsOf(this.rootStore.workspaceRoot.currentWorkspace?.id);
  }

  get totalProjectIds() {
    if (!this.rootStore.workspaceRoot.currentWorkspace) return undefined;
    const { unarchived, archived } = this.currentLists;
    return [...(unarchived ?? []), ...(archived ?? [])].map((project) => project.id);
  }

  get filteredProjectIds() {
    const {
      currentWorkspaceDisplayFilters: displayFilters,
      currentWorkspaceFilters: filters,
      searchQuery,
    } = this.filters;
    const { unarchived, archived } = this.currentLists;
    if (!displayFilters || !filters || !unarchived || !archived) return undefined;
    const today = startOfToday();
    const found = [...unarchived, ...archived].filter(
      (project) => projectMatches(project, searchQuery) && shouldFilterProject(project, displayFilters, filters, today)
    );
    return orderProjects(found, displayFilters.order_by).map((project) => project.id);
  }

  get joinedProjectIds() {
    return this.joinedProjectIdsOf(this.rootStore.workspaceRoot.currentWorkspace?.id);
  }

  joinedProjectIdsOf = (workspaceId: string | undefined) => this.joinedIn(workspaceId).map((project) => project.id);

  /**
   * The project as nerve last answered it, of the copies the store holds: its own read's and its workspace's lists'
   * (a list fetched after the read shows a change made meanwhile, a role for one; P8b's F-3). The changes nerve
   * confirmed are made on every copy that holds the project, and one it answers with the whole of the project takes it
   * out of the list of the class it is not in, archived or not (v0 design 7.7). Nothing once deleted or left until a
   * list has it again (a public project, to one no longer its member), or when its workspace is no longer among the
   * caller's.
   */
  getProjectById = (projectId: string | undefined | null) => this.facts.get(projectId);

  /** @description when nerve answered the copy getProjectById gives (M7/P7 spec 2.3); 0 when it gives none */
  answeredAtOf = (projectId: string): number => this.facts.newest(projectId)?.answeredAt ?? 0;

  /** IDs represented in the workspace's lists or individual reads, for permission-scope observation. */
  knownProjectIds = (workspaceId: string): string[] => this.facts.known(workspaceId);

  unarchivedProjectIdsOf = (workspaceId?: string) => this.facts.directory(workspaceId, false)?.map(({ id }) => id);

  getProjectIdentifierById = computedFn(
    (projectId: string | undefined | null): string | undefined => this.getProjectById(projectId)?.identifier
  );

  /** The current workspace's project that identifier names. */
  getProjectByIdentifier = computedFn((projectIdentifier: string): Project | undefined => {
    const { unarchived, archived } = this.currentLists;
    return [...(unarchived ?? []), ...(archived ?? [])].find((project) => project.identifier === projectIdentifier);
  });

  /**
   * @description fetches the workspace's projects that are not archived, and shows them with the changes nerve
   * confirmed meanwhile; gives what it shows, or undefined for a fetch a newer one overtook or a change of session cut
   * (Reconciled.fetch)
   */
  fetchProjects = (workspace: WorkspaceRef): Promise<Project[] | undefined> =>
    this.facts.fetchDirectory(workspace.id, false, () => this.service.list(workspace.slug, false));

  /** @description fetches the workspace's archived projects, as fetchProjects */
  fetchArchivedProjects = (workspace: WorkspaceRef): Promise<Project[] | undefined> =>
    this.facts.fetchDirectory(workspace.id, true, () => this.service.list(workspace.slug, true));

  /** @description reads the project alone, as the caller sees it (a page of the project), as fetchProjects */
  fetchProject = (projectId: string): Promise<Project | null | undefined> =>
    this.rootStore.observeProfileRead({ kind: "project", id: projectId }, () =>
      this.facts.fetchDetail(projectId, () => this.service.get(projectId))
    );

  /**
   * @description has the project held, for what nerve answered of it before the store knew it: while the workspace's
   * projects are being read, they are waited for, and only one they do not bring is read alone. Otherwise a list of
   * many projects' work items, answered first, would read each of them. What asks for it, that list too, is not shown
   * meanwhile: as long as the read of the projects takes, which nerve ends by its request_timeout.
   */
  ensureProject = async (workspaceId: string, projectId: string): Promise<void> => {
    if (!this.getProjectById(projectId)) await this.facts.directoryRead(workspaceId);
    if (!this.getProjectById(projectId)) await this.fetchProject(projectId);
  };

  /** @description whether identifier can name a new project of the workspace */
  checkProjectIdentifier = (workspaceSlug: string, identifier: string): Promise<IdentifierAvailability> =>
    this.service.checkIdentifier(workspaceSlug, identifier);

  /**
   * @description creates a project: it comes first in its workspace's list, as nerve lists it, the caller's sidebar
   * having it first. Fails, changing nothing, when nerve refuses.
   */
  createProject = (workspaceSlug: string, data: ProjectCreate): Promise<Project> =>
    this.changes(async () => {
      const project = await this.service.create(workspaceSlug, data);
      this.facts.enter(project);
      return project;
    });

  /** @description changes a project; the store then shows nerve's answer. Fails, changing nothing, when refused. */
  updateProject = (projectId: string, data: ProjectUpdate): Promise<Project> =>
    this.changes(() => this.send(projectId, data));

  /**
   * @description turns a field of a project that is on or off the other way, from its value as nerve last answered it,
   * in the change's turn: two quick turns end where they began. Fails, changing nothing, when nerve refuses, or asking
   * nerve nothing when the store does not give the project.
   */
  toggleProject = (projectId: string, field: ProjectToggleField): Promise<Project> =>
    this.changes(async () => {
      // set by its key, which checks the value against ProjectUpdate (a computed key in a literal would not)
      const data: ProjectUpdate = {};
      data[field] = !this.held(projectId)[field];
      return this.send(projectId, data);
    });

  /**
   * @description turns the archiving of a project's closed work items on, after a month, or off, as toggleProject:
   * from the value nerve last answered, in the change's turn
   */
  toggleAutoArchive = (projectId: string): Promise<Project> =>
    this.changes(() => this.send(projectId, { archive_in: this.held(projectId).archive_in === 0 ? 1 : 0 }));

  /** @description deletes a project, which the store then no longer gives; fails, changing nothing, when refused */
  deleteProject = (project: ProjectRef): Promise<void> =>
    this.changes(async () => {
      await this.service.delete(project.id);
      this.forget(project);
    });

  /** @description archives a project: it moves to the end of its workspace's archived list until the next fetch */
  archiveProject = (projectId: string): Promise<Project> =>
    this.changes(() =>
      this.facts.change(projectId, () => this.service.archive(projectId), {
        lists: true,
        confirmed: (project) => this.rootStore.favorites.forgetProject(project.workspace_id, project.id),
      })
    );

  /** @description unarchives a project: it moves to the end of its workspace's list until the next fetch */
  restoreProject = (projectId: string): Promise<Project> =>
    this.changes(() => this.facts.change(projectId, () => this.service.unarchive(projectId), { lists: true }));

  /**
   * @description makes the caller a member of a project; the store then shows it as he now sees it, in its place in
   * its list, else last. Fails, changing nothing, when nerve refuses.
   */
  joinProject = (projectId: string): Promise<Project> =>
    this.changes(() => this.facts.change(projectId, () => this.service.join(projectId), { lists: true }));

  /**
   * @description ends the caller's membership of a project, which the store then no longer gives (nerve may still
   * list a public one to him: the next fetch shows it). Fails, changing nothing, when nerve refuses (its only admin).
   */
  leaveProject = (project: ProjectRef): Promise<void> =>
    this.changes(() =>
      this.facts.whileCurrent(
        project.id,
        () => this.service.leave(project.id),
        () => this.forget(project)
      )
    );

  /**
   * @description moves a project in the caller's sidebar where he dropped it: right before the project droppedOnId
   * names, or right after it; last, when his projects no longer have that one. Its place is reckoned in the change's
   * turn, from all his projects as nerve last answered them, of which the list he dropped it in may show a part; the
   * store then shows the place nerve gives it. Fails, changing nothing, when nerve refuses, or asking nerve nothing
   * when his projects no longer have it in its turn (left, archived or deleted before it).
   */
  updateProjectSortOrder = (project: ProjectRef, droppedOnId: string, at: "before" | "after"): Promise<void> =>
    this.changes(async () => {
      const joined = this.joinedIn(project.workspace_id);
      if (!joined.some((held) => held.id === project.id)) throw new Error("Project not found");
      const sortOrder = placeAt(joined, "sort_order", droppedOnId, at, SIDEBAR_STEP);
      if (sortOrder === undefined) return;
      await this.facts.whileCurrent(
        project.id,
        () => this.preferences.update(project.id, { sort_order: sortOrder }),
        ({ sort_order }) => this.facts.confirm(project, (held) => ({ ...held, sort_order }))
      );
    });

  /**
   * @description a change nerve confirmed to what the caller sees of a project, by another store (its members, his
   * role in it) or this one: it is made wherever the store shows the project, and on the answers of the fetches out
   * (reconciled.ts)
   */
  confirmProject = (project: ProjectRef, change: Change<Project>): void => this.facts.confirm(project, change);

  withCurrentProject = <T>(projectId: string, send: () => Promise<T>, confirm: (result: T) => void): Promise<T> =>
    this.facts.whileCurrent(projectId, send, confirm);

  /** Sends an edit of a project, its turn come. */
  private send(projectId: string, data: ProjectUpdate): Promise<Project> {
    return this.facts.change(projectId, () => this.service.update(projectId, data), { lists: false });
  }

  /** The project as the store gives it; fails when it gives none. */
  private held(projectId: string): Project {
    const project = this.getProjectById(projectId);
    if (!project) throw new Error("Project not found");
    return project;
  }

  /** The workspace's projects the caller is a member of, not archived, by their place in his sidebar. */
  private joinedIn(workspaceId: string | undefined): Project[] {
    const joined = (this.facts.directory(workspaceId, false) ?? []).filter((project) => project.member_role !== null);
    return sortBy(joined, "sort_order");
  }

  /** The project leaves both lists, its own read is gone, and the caller's favorites of it too (M7/P7 spec 2.7). */
  private forget(project: ProjectRef) {
    this.facts.forget(project);
    this.rootStore.favorites.forgetProject(project.workspace_id, project.id);
  }
}
