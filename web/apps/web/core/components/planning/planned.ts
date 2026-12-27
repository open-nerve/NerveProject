/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Cycle, Module } from "@nerve/api-client";
// hooks
import type { Mounted } from "@/hooks/use-followed-change";
// lib
import type { PlanningDomain } from "@/lib/planning-switch";
// store
import type { IUserPermissionStore } from "@/store/user/permissions.store";

/** What a cycle and a module have in common, by which their pages change, archive, restore and delete either. */
export type Planned = Pick<Cycle & Module, "id" | "name" | "archived_at" | "created_by_id">;

/** The dialogs of a planned thing's quick actions, which its page opens: they change it, archive it or delete it. */
export type PlannedDialog = "edit" | "archive" | "delete";

/** What a planned thing's quick actions have of the page they are on, its host. */
export type PlannedPage<T, Dialog extends string = PlannedDialog> = {
  /** Opens the page's dialog of the thing. */
  openDialog: (dialog: Dialog, planned: T) => void;
  /** Whether the page is still mounted: a change sent from it is followed while it is, though its row has gone. */
  pageMounted: Mounted;
};

/** The keys of a toast that says a change is made. */
type Made = { title: string; message: string };

/**
 * A domain of a project's planning as the parts its pages share take it (planned-dialogs.tsx, planned-quick-actions.tsx):
 * what is its own of archiving, restoring and deleting one of its things. The cycles' is CYCLES, the modules' MODULES.
 */
export type PlannedDomain<T extends Planned> = {
  /** Its name in the addresses of the project: its list's, its archive's. */
  path: PlanningDomain;
  /** Where a page's address says which one it shows: its own page's param, its preview's query. */
  shown: { param: string; peek: string };
  /** The store's changes of one. */
  useChanges: () => Record<"archive" | "unarchive" | "remove", (id: string) => Promise<unknown>>;
  /** The page the caller is on. */
  usePage: () => PlannedPage<T>;
  /** What the caller may do with the project's, as nerve decides it. */
  rights: (permissions: IUserPermissionStore) => {
    canWrite: (workspaceSlug: string, projectId: string) => boolean;
    canDelete: (workspaceSlug: string, projectId: string, createdByCaller: boolean) => boolean;
  };
  /** What its state allows of one not archived: its change and its deletion alike, and its archive. */
  allows: (planned: T) => { change: boolean; archive: boolean };
  /** Its words, the keys whole. */
  says: {
    /** notYet: why one that its state does not let be archived is not. */
    archive: { title: string; body: string; notYet: string; made: Made };
    restore: { made: Made };
    delete: { title: string; body: string; made: Made };
  };
};
