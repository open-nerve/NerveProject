/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computedFn } from "mobx-utils";
// nerve imports
import type { ApiClient, Cycle, CycleListItem, CycleProgress } from "@nerve/api-client";
// lib
import { ReconciledByKey } from "@/lib/reconciled";
// services
import { CyclesService } from "@/services/planning/cycles.service";
// store
import type { RootStore } from "@/store/root.store";
import type { ICycleChanges } from "./cycle-changes";
import { CycleChanges } from "./cycle-changes";
import { PlannedCopies } from "./planned-copies";

export interface ICycleStore extends ICycleChanges {
  // computed actions
  getCycleById: (cycleId: string | null | undefined) => Cycle | undefined;
  answeredAtOf: (cycleId: string) => number;
  getCycleRow: (cycleId: string | null | undefined) => CycleListItem | undefined;
  getProjectCycleIds: (projectId: string | null | undefined) => string[] | undefined;
  getActiveCycleId: (projectId: string | null | undefined) => string | null | undefined;
  getArchivedCycleIds: (projectId: string | null | undefined) => string[] | undefined;
  getCycleProgress: (cycleId: string | null | undefined) => CycleProgress | undefined;
  // fetch actions
  fetchCycles: (projectId: string) => Promise<CycleListItem[] | undefined>;
  fetchArchivedCycles: (projectId: string) => Promise<CycleListItem[] | undefined>;
  fetchCycle: (cycleId: string) => Promise<Cycle | null | undefined>;
  fetchProgress: (cycleId: string) => Promise<CycleProgress | undefined>;
}

/**
 * The cycles of the projects of a session (M6 design 3.1–3.8, P5a spec 2.2): each project's two lists and each cycle's
 * own read (PlannedCopies), and its progress, by its id. Its assignees and the counts it was frozen with come, as its
 * counts, from its list's row alone. Every reader takes its project or cycle from its caller (the route's), never from
 * the address in the router store. Its service sends with the session's client; fetches do not queue. Its changes go
 * one at a time and write nerve's answers into every copy that holds the cycle (cycle-changes.ts, v0 design 7.7).
 */
export class CycleStore implements ICycleStore {
  /** The cycles' lists and own reads. */
  private readonly copies: PlannedCopies<Cycle, CycleListItem>;
  /** Each cycle's progress: its status, its live progress, and what it was frozen with. */
  private readonly progress = new ReconciledByKey<CycleProgress>();
  // services
  private readonly service: CyclesService;
  /** The changes of the cycles, which write nerve's answers into the values above. */
  private readonly changes: CycleChanges;

  constructor(rootStore: RootStore, api: ApiClient) {
    this.service = new CyclesService(api);
    this.copies = new PlannedCopies(rootStore, "cycle");
    const { copies, progress, fetchCycles, fetchProgress } = this;
    const held = { copies, progress, fetchCycles, fetchProgress };
    // the lists of work items a transfer changes: their store reads then (built after this store)
    this.changes = new CycleChanges(held, this.service, ({ workspace_id, project_id }) => {
      const workspace = rootStore.workspaceRoot.workspaces?.find(({ id }) => id === workspace_id);
      if (workspace) rootStore.issue.markScopeListsStale(rootStore.issue.scope(workspace.slug, project_id));
    });
  }

  /**
   * @description the cycle's fields as nerve last answered them, of its own read and its project's lists' rows; nothing
   * until one of them has it, or once the project store no longer gives its project
   */
  getCycleById = (cycleId: string | null | undefined) => this.copies.get(cycleId);

  /** @description when nerve answered the copy getCycleById gives (M7/P7 spec 2.3); 0 when it gives none */
  answeredAtOf = (cycleId: string): number => this.copies.newest(cycleId)?.answeredAt ?? 0;

  /**
   * @description the cycle's row of its project's list answered last (its counts, its assignees, the counts it was
   * frozen with), with the cycle's fields as nerve last answered them (getCycleById); nothing until a list has it
   */
  getCycleRow = (cycleId: string | null | undefined) => this.copies.row(cycleId);

  /** @description the project's cycles that are not archived, in nerve's order; undefined until fetched */
  getProjectCycleIds = (projectId: string | null | undefined) => this.copies.ids("unarchived", projectId);

  /**
   * @description the project's cycle in progress: the first of its cycles that are not archived whose status, as nerve
   * last answered it, is current; null for none, undefined until fetched
   */
  getActiveCycleId = computedFn((projectId: string | null | undefined): string | null | undefined => {
    const cycleIds = this.getProjectCycleIds(projectId);
    return cycleIds && (cycleIds.find((cycleId) => this.getCycleById(cycleId)?.status === "current") ?? null);
  });

  /** @description the project's archived cycles, the latest archived first; undefined until fetched */
  getArchivedCycleIds = (projectId: string | null | undefined) => this.copies.ids("archived", projectId);

  /** @description the cycle's progress, of a cycle the store shows (getCycleById); undefined until fetched */
  getCycleProgress = computedFn((cycleId: string | null | undefined): CycleProgress | undefined => {
    const cycle = this.getCycleById(cycleId);
    return cycle && this.progress.get(cycle.id);
  });

  /**
   * @description fetches the project's cycles that are not archived and shows them with the changes nerve confirmed
   * meanwhile; gives what it shows, or undefined for a fetch a newer one overtook or a change of session cut
   * (Reconciled.fetch)
   */
  fetchCycles = (projectId: string): Promise<CycleListItem[] | undefined> =>
    this.copies.unarchived.fetch(projectId, () => this.service.list(projectId));

  /** @description fetches the project's archived cycles, as fetchCycles */
  fetchArchivedCycles = (projectId: string): Promise<CycleListItem[] | undefined> =>
    this.copies.archived.fetch(projectId, () => this.service.listArchived(projectId));

  /** @description reads the cycle alone, an archived one too, as fetchCycles; null for one deleted meanwhile */
  fetchCycle = (cycleId: string): Promise<Cycle | null | undefined> =>
    this.copies.details.fetch(cycleId, () => this.service.get(cycleId));

  /** @description reads the cycle's progress, as fetchCycles */
  fetchProgress = (cycleId: string): Promise<CycleProgress | undefined> =>
    this.progress.fetch(cycleId, () => this.service.progress(cycleId));

  // changes (cycle-changes.ts)
  create: ICycleStore["create"] = (projectId, body) => this.changes.create(projectId, body);
  update: ICycleStore["update"] = (cycleId, body) => this.changes.update(cycleId, body);
  remove: ICycleStore["remove"] = (cycleId) => this.changes.remove(cycleId);
  archive: ICycleStore["archive"] = (cycleId) => this.changes.archive(cycleId);
  unarchive: ICycleStore["unarchive"] = (cycleId) => this.changes.unarchive(cycleId);
  transfer: ICycleStore["transfer"] = (cycleId, targetCycleId) => this.changes.transfer(cycleId, targetCycleId);
}
