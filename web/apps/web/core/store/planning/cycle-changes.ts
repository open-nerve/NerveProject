/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { runInAction } from "mobx";
// nerve imports
import type {
  Cycle,
  CycleCreate,
  CycleListItem,
  CycleProgress,
  CycleTransferResult,
  CycleUpdate,
} from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import type { ReconciledByKey } from "@/lib/reconciled";
// services
import type { CyclesService } from "@/services/planning/cycles.service";
// local imports
import type { PlannedCopies } from "./planned-copies";
import { NO_WORK_ITEMS } from "./planned-copies";

export interface ICycleChanges {
  // changes
  create: (projectId: string, body: CycleCreate) => Promise<Cycle>;
  update: (cycleId: string, body: CycleUpdate) => Promise<Cycle>;
  remove: (cycleId: string) => Promise<void>;
  archive: (cycleId: string) => Promise<Cycle>;
  unarchive: (cycleId: string) => Promise<Cycle>;
  transfer: (cycleId: string, targetCycleId: string) => Promise<CycleTransferResult>;
}

/** What the changes write nerve's answers into, and fetch again: the cycle store's (CycleStore). */
type HeldCycles = {
  readonly copies: PlannedCopies<Cycle, CycleListItem>;
  readonly progress: ReconciledByKey<CycleProgress>;
  fetchCycles: (projectId: string) => Promise<unknown>;
  fetchProgress: (cycleId: string) => Promise<unknown>;
};

/** A cycle nerve has just created, as its project's list gives it: it has no work items yet, so these are exact. */
const newRow = (cycle: Cycle): CycleListItem => ({
  ...cycle,
  ...NO_WORK_ITEMS,
  assignee_ids: [],
  progress_snapshot: null,
});

/**
 * The changes of the cycles (P5a spec 2.2), one at a time (v0 design 7.7). Once nerve confirms a change, its answer is
 * written into every copy of the cycle the store holds, as PlannedCopies writes it, and its status into its progress;
 * nerve's answers have no counts, and what a transfer moved is fetched again, never reckoned. A deletion or a transfer
 * finds its cycle in its turn. A refusal fails the change and writes nothing.
 */
export class CycleChanges implements ICycleChanges {
  /** The changes of the cycles, sent one at a time. */
  private readonly queue = oneAtATime();

  constructor(
    private readonly cycles: HeldCycles,
    private readonly service: CyclesService,
    /** Has the lists of the work items of the cycle's project read again, where a page shows them. */
    private readonly refreshWorkItems: (cycle: Cycle) => void
  ) {}

  /**
   * @description creates a cycle: first of its project's list, as nerve lists it (its sort order the lowest), of no
   * work items. Fails, changing nothing, when nerve refuses.
   */
  create = (projectId: string, body: CycleCreate): Promise<Cycle> =>
    this.queue(async () => {
      const cycle = await this.service.create(projectId, body);
      this.cycles.copies.enter(newRow(cycle));
      return cycle;
    });

  /**
   * @description changes a cycle; the store then shows nerve's answer. A change of its days fetches its progress
   * again, whose burndown nerve reckons over them (as transfer's fetches: a failed one leaves what the store had).
   * Fails, changing nothing, when refused.
   */
  update = (cycleId: string, body: CycleUpdate): Promise<Cycle> =>
    this.queue(async () => {
      const cycle = await this.service.update(cycleId, body);
      this.write(cycle, () => this.cycles.copies.change(cycle));
      if ("start_date" in body || "end_date" in body) void Promise.allSettled([this.cycles.fetchProgress(cycle.id)]);
      return cycle;
    });

  /**
   * @description archives an ended cycle: its row moves first into its project's archive. One archived already is
   * answered as nerve holds it, which the store writes. Fails, changing nothing, when refused.
   */
  archive = (cycleId: string): Promise<Cycle> =>
    this.queue(async () => {
      const cycle = await this.service.archive(cycleId);
      this.write(cycle, () => this.cycles.copies.move(cycle, "archived"));
      return cycle;
    });

  /** @description unarchives a cycle: its row moves first into its project's list, as archive */
  unarchive = (cycleId: string): Promise<Cycle> =>
    this.queue(async () => {
      const cycle = await this.service.unarchive(cycleId);
      this.write(cycle, () => this.cycles.copies.move(cycle, "unarchived"));
      return cycle;
    });

  /**
   * @description deletes a cycle, which the store then no longer gives, nor its progress. Fails, changing nothing,
   * when nerve refuses, or asking nerve nothing when the store does not give the cycle in its turn.
   */
  remove = (cycleId: string): Promise<void> =>
    this.inTurn(cycleId, async (cycle) => {
      await this.service.remove(cycle.id);
      this.cycles.copies.remove(cycle);
    });

  /**
   * @description moves an ended cycle's unfinished work items to the target cycle; gives how many moved. Then it
   * fetches again both cycles' progress and their project's list, whose counts changed (the queue does not wait for
   * them; a failed fetch leaves what the store had), and has the lists of work items shown read again: nerve does not
   * say which it moved. Fails, changing nothing, as remove.
   */
  transfer = (cycleId: string, targetCycleId: string): Promise<CycleTransferResult> =>
    this.inTurn(cycleId, async (cycle) => {
      const result = await this.service.transfer(cycle.id, targetCycleId);
      this.refreshWorkItems(cycle);
      void Promise.allSettled([
        this.cycles.fetchProgress(cycle.id),
        this.cycles.fetchProgress(targetCycleId),
        this.cycles.fetchCycles(cycle.project_id),
      ]);
      return result;
    });

  /** Sends a change of a cycle in its turn, with the cycle as the store gives it then; fails when it gives none. */
  private inTurn<T>(cycleId: string, send: (cycle: Cycle) => Promise<T>): Promise<T> {
    return this.queue(() => send(this.cycles.copies.held(cycleId)));
  }

  /**
   * Writes a cycle as nerve answered it: into its copies, by write, and its status into its progress, which the pages
   * count by. A module's progress names no status (Progress), so its changes write none.
   */
  private write(cycle: Cycle, write: () => void): void {
    runInAction(() => {
      write();
      this.cycles.progress.confirm(cycle.id, (progress) => ({ ...progress, status: cycle.status }));
    });
  }
}
