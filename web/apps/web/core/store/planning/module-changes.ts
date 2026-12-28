/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type {
  Module,
  ModuleCreate,
  ModuleLink,
  ModuleLinkCreate,
  ModuleLinkUpdate,
  ModuleListItem,
  ModuleUpdate,
} from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import type { ReconciledByKey } from "@/lib/reconciled";
import { dropped, prepended, replaced } from "@/lib/reconciled";
// services
import type { ModulesService } from "@/services/planning/modules.service";
// local imports
import type { PlannedCopies } from "./planned-copies";
import { NO_WORK_ITEMS } from "./planned-copies";

/** Whom a change of a module's members adds and whom it removes: one click of a multiple choice, or a command (R6). */
type MembersChange = { add: string[]; remove: string[] };

export interface IModuleChanges {
  // changes
  create: (projectId: string, body: ModuleCreate) => Promise<Module>;
  update: (moduleId: string, body: ModuleUpdate) => Promise<Module>;
  changeMembers: (moduleId: string, change: MembersChange) => Promise<Module>;
  remove: (moduleId: string) => Promise<void>;
  archive: (moduleId: string) => Promise<Module>;
  unarchive: (moduleId: string) => Promise<Module>;
  addLink: (moduleId: string, body: ModuleLinkCreate) => Promise<ModuleLink>;
  changeLink: (linkId: string, body: ModuleLinkUpdate) => Promise<ModuleLink>;
  removeLink: (linkId: string) => Promise<void>;
}

/** What the changes write nerve's answers into, find their link in and fetch again: the module store's (ModuleStore). */
type HeldModules = {
  readonly copies: PlannedCopies<Module, ModuleListItem>;
  readonly links: ReconciledByKey<ModuleLink[]>;
  fetchProgress: (moduleId: string) => Promise<unknown>;
};

/**
 * The members, all of them, that a change makes of those nerve last answered: in their order, but whom it removes,
 * then whom it adds; one who has left the project since stays, as nerve keeps him (member_ids replaces the whole set).
 */
const membersAfter = (members: string[], { add, remove }: MembersChange): string[] => {
  const after = new Set(members);
  for (const memberId of remove) after.delete(memberId);
  for (const memberId of add) after.add(memberId);
  return [...after];
};

/**
 * The changes of the modules and their links (P6a spec 2.2), one at a time (v0 design 7.7). Once nerve confirms a
 * change, its answer is written into every copy the store holds: a module's as PlannedCopies writes it, a link's into its
 * module's links; nerve's answers have no counts. A change of the members reckons its whole
 * set in its turn, from the members nerve last answered (R6); a deletion finds its module, and a change or removal of a
 * link its link, in its turn. A refusal fails the change and writes nothing (R11).
 */
export class ModuleChanges implements IModuleChanges {
  /** The changes of the modules and their links, sent one at a time. */
  private readonly queue = oneAtATime();

  constructor(
    private readonly modules: HeldModules,
    private readonly service: ModulesService
  ) {}

  /**
   * @description creates a module: first of its project's list, as nerve lists it (its sort order the lowest), of no
   * work items. Fails, changing nothing, when nerve refuses.
   */
  create = (projectId: string, body: ModuleCreate): Promise<Module> =>
    this.queue(async () => {
      const module = await this.service.create(projectId, body);
      // no work items yet, so its counts are exact
      this.modules.copies.enter({ ...module, ...NO_WORK_ITEMS });
      return module;
    });

  /**
   * @description changes the fields body names as the caller gives them (a form's member_ids, the whole set); the
   * store then shows nerve's answer. A change of its days fetches its progress again, whose burndown nerve reckons over
   * them (the queue does not wait for it; a failed fetch leaves what the store had). Fails, changing nothing, when
   * refused.
   */
  update = (moduleId: string, body: ModuleUpdate): Promise<Module> =>
    this.queue(async () => {
      const module = await this.service.update(moduleId, body);
      this.modules.copies.change(module);
      if ("start_date" in body || "target_date" in body)
        void Promise.allSettled([this.modules.fetchProgress(module.id)]);
      return module;
    });

  /**
   * @description adds and removes members of a module: its whole set is reckoned in the change's turn, from the members
   * nerve last answered, so two quick changes both hold. Fails, changing nothing, as remove.
   */
  changeMembers = (moduleId: string, change: MembersChange): Promise<Module> =>
    this.inTurn(moduleId, async (module) => {
      const changed = await this.service.update(module.id, { member_ids: membersAfter(module.member_ids, change) });
      this.modules.copies.change(changed);
      return changed;
    });

  /**
   * @description archives a completed or cancelled module: its row moves first into its project's archive. One
   * archived already is answered as nerve holds it, which the store writes. Fails, changing nothing, when refused.
   */
  archive = (moduleId: string): Promise<Module> =>
    this.queue(async () => {
      const module = await this.service.archive(moduleId);
      this.modules.copies.move(module, "archived");
      return module;
    });

  /** @description unarchives a module: its row moves first into its project's list, as archive */
  unarchive = (moduleId: string): Promise<Module> =>
    this.queue(async () => {
      const module = await this.service.unarchive(moduleId);
      this.modules.copies.move(module, "unarchived");
      return module;
    });

  /**
   * @description deletes a module, which the store then no longer gives, nor its progress and links. Fails, changing
   * nothing, when nerve refuses, or asking nerve nothing when the store does not give the module in its turn.
   */
  remove = (moduleId: string): Promise<void> =>
    this.inTurn(moduleId, async (module) => {
      await this.service.remove(module.id);
      this.modules.copies.remove(module);
    });

  /**
   * @description adds a link to a module: first of its links, as nerve lists them, its metadata empty until nerve has
   * read it (R10). Fails, changing nothing, when refused.
   */
  addLink = (moduleId: string, body: ModuleLinkCreate): Promise<ModuleLink> =>
    this.queue(async () => {
      const link = await this.service.addLink(moduleId, body);
      this.modules.links.confirm(link.module_id, prepended([link]));
      return link;
    });

  /**
   * @description changes a link's address or title; its module's links then show nerve's answer (a new address's
   * metadata empty). Fails, changing nothing, when nerve refuses, or asking nerve nothing when the store does not give
   * the link in its turn.
   */
  changeLink = (linkId: string, body: ModuleLinkUpdate): Promise<ModuleLink> =>
    this.linkInTurn(linkId, async (link) => {
      const changed = await this.service.changeLink(link.id, body);
      this.modules.links.confirm(changed.module_id, replaced(changed));
      return changed;
    });

  /** @description removes a link from its module's links, as changeLink */
  removeLink = (linkId: string): Promise<void> =>
    this.linkInTurn(linkId, async (link) => {
      await this.service.removeLink(link.id);
      this.modules.links.confirm(link.module_id, dropped(link.id));
    });

  /** Sends a change of a module in its turn, with the module as the store gives it then; fails when it gives none. */
  private inTurn<T>(moduleId: string, send: (module: Module) => Promise<T>): Promise<T> {
    return this.queue(() => send(this.modules.copies.held(moduleId)));
  }

  /**
   * Sends a change of a link in its turn, with the link as its module's links hold it then; fails when the store holds
   * it no longer, or no longer gives its module.
   */
  private linkInTurn<T>(linkId: string, send: (link: ModuleLink) => Promise<T>): Promise<T> {
    return this.queue(() => {
      const link = this.modules.links
        .values()
        .flat()
        .find((held) => held.id === linkId);
      if (!link || !this.modules.copies.get(link.module_id)) throw new Error("Link not found");
      return send(link);
    });
  }
}
