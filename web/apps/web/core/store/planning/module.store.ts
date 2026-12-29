/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computedFn } from "mobx-utils";
// nerve imports
import type { ApiClient, Module, ModuleLink, ModuleListItem, Progress } from "@nerve/api-client";
// lib
import { ReconciledByKey } from "@/lib/reconciled";
// services
import { ModulesService } from "@/services/planning/modules.service";
// store
import type { RootStore } from "@/store/root.store";
import type { IModuleChanges } from "./module-changes";
import { ModuleChanges } from "./module-changes";
import { PlannedCopies } from "./planned-copies";

export interface IModuleStore extends IModuleChanges {
  // computed actions
  getModuleById: (moduleId: string | null | undefined) => Module | undefined;
  answeredAtOf: (moduleId: string) => number;
  getModuleRow: (moduleId: string | null | undefined) => ModuleListItem | undefined;
  getProjectModuleIds: (projectId: string | null | undefined) => string[] | undefined;
  getArchivedModuleIds: (projectId: string | null | undefined) => string[] | undefined;
  getModuleProgress: (moduleId: string | null | undefined) => Progress | undefined;
  getModuleLinks: (moduleId: string | null | undefined) => ModuleLink[] | undefined;
  // fetch actions
  fetchModules: (projectId: string) => Promise<ModuleListItem[] | undefined>;
  fetchArchivedModules: (projectId: string) => Promise<ModuleListItem[] | undefined>;
  fetchModule: (moduleId: string) => Promise<Module | null | undefined>;
  fetchProgress: (moduleId: string) => Promise<Progress | undefined>;
  fetchLinks: (moduleId: string) => Promise<ModuleLink[] | undefined>;
}

/**
 * The modules of the projects of a session (M6 design 3.2, 3.5–3.8, P6a spec 2.2): each project's two lists and each
 * module's own read (PlannedCopies), and its progress and its links, by its id. Every reader takes its project or
 * module from its caller (the route's), never from the address in the router store. Its service sends with the
 * session's client; fetches do not queue. Its changes go one at a time and write nerve's answers into every copy that
 * holds the module or the link (module-changes.ts, v0 design 7.7).
 */
export class ModuleStore implements IModuleStore {
  /** The modules' lists and own reads. */
  private readonly copies: PlannedCopies<Module, ModuleListItem>;
  /** Each module's live progress and burndown. */
  private readonly progress = new ReconciledByKey<Progress>();
  /** Each module's links, the latest added first. */
  private readonly links = new ReconciledByKey<ModuleLink[]>();
  // services
  private readonly service: ModulesService;
  /** The changes of the modules and their links, which write nerve's answers into the values above. */
  private readonly changes: ModuleChanges;

  constructor(rootStore: RootStore, api: ApiClient) {
    this.service = new ModulesService(api);
    this.copies = new PlannedCopies(rootStore, "module");
    const { copies, links, fetchProgress } = this;
    this.changes = new ModuleChanges({ copies, links, fetchProgress }, this.service);
  }

  /**
   * @description the module's fields as nerve last answered them, of its own read and its project's lists' rows;
   * nothing until one of them has it, or once the project store no longer gives its project
   */
  getModuleById = (moduleId: string | null | undefined) => this.copies.get(moduleId);

  /** @description when nerve answered the copy getModuleById gives (M7/P7 spec 2.3); 0 when it gives none */
  answeredAtOf = (moduleId: string): number => this.copies.newest(moduleId)?.answeredAt ?? 0;

  /**
   * @description the module's row of its project's list answered last (its six counts), with the module's fields as
   * nerve last answered them (getModuleById); nothing until a list has it
   */
  getModuleRow = (moduleId: string | null | undefined) => this.copies.row(moduleId);

  /** @description the project's modules that are not archived, in nerve's order; undefined until fetched */
  getProjectModuleIds = (projectId: string | null | undefined) => this.copies.ids("unarchived", projectId);

  /** @description the project's archived modules, the latest archived first; undefined until fetched */
  getArchivedModuleIds = (projectId: string | null | undefined) => this.copies.ids("archived", projectId);

  /** @description the module's progress, of a module the store shows (getModuleById); undefined until fetched */
  getModuleProgress = computedFn((moduleId: string | null | undefined): Progress | undefined => {
    const shown = this.getModuleById(moduleId);
    return shown && this.progress.get(shown.id);
  });

  /** @description the module's links, of a module the store shows (getModuleById); undefined until fetched */
  getModuleLinks = computedFn((moduleId: string | null | undefined): ModuleLink[] | undefined => {
    const shown = this.getModuleById(moduleId);
    return shown && this.links.get(shown.id);
  });

  /**
   * @description fetches the project's modules that are not archived and shows them with the changes nerve confirmed
   * meanwhile; gives what it shows, or undefined for a fetch a newer one overtook or a change of session cut
   * (Reconciled.fetch)
   */
  fetchModules = (projectId: string): Promise<ModuleListItem[] | undefined> =>
    this.copies.unarchived.fetch(projectId, () => this.service.list(projectId));

  /** @description fetches the project's archived modules, as fetchModules */
  fetchArchivedModules = (projectId: string): Promise<ModuleListItem[] | undefined> =>
    this.copies.archived.fetch(projectId, () => this.service.listArchived(projectId));

  /** @description reads the module alone, an archived one too, as fetchModules; null for one deleted meanwhile */
  fetchModule = (moduleId: string): Promise<Module | null | undefined> =>
    this.copies.details.fetch(moduleId, () => this.service.get(moduleId));

  /** @description reads the module's progress, as fetchModules */
  fetchProgress = (moduleId: string): Promise<Progress | undefined> =>
    this.progress.fetch(moduleId, () => this.service.progress(moduleId));

  /** @description reads the module's links, as fetchModules */
  fetchLinks = (moduleId: string): Promise<ModuleLink[] | undefined> =>
    this.links.fetch(moduleId, () => this.service.links(moduleId));

  // changes (module-changes.ts)
  create: IModuleStore["create"] = (projectId, body) => this.changes.create(projectId, body);
  update: IModuleStore["update"] = (moduleId, body) => this.changes.update(moduleId, body);
  changeMembers: IModuleStore["changeMembers"] = (moduleId, change) => this.changes.changeMembers(moduleId, change);
  remove: IModuleStore["remove"] = (moduleId) => this.changes.remove(moduleId);
  archive: IModuleStore["archive"] = (moduleId) => this.changes.archive(moduleId);
  unarchive: IModuleStore["unarchive"] = (moduleId) => this.changes.unarchive(moduleId);
  addLink: IModuleStore["addLink"] = (moduleId, body) => this.changes.addLink(moduleId, body);
  changeLink: IModuleStore["changeLink"] = (linkId, body) => this.changes.changeLink(linkId, body);
  removeLink: IModuleStore["removeLink"] = (linkId) => this.changes.removeLink(linkId);
}
