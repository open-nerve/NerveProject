/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useMemo, type ReactNode } from "react";
// nerve imports
import type { Module } from "@nerve/api-client";
// components
import type { PlannedDialog } from "@/components/planning/planned";
import { ArchivePlannedDialog, DeletePlannedDialog } from "@/components/planning/planned-dialogs";
// hooks
import { useDialogs } from "@/hooks/use-dialogs";
import { useMounted } from "@/hooks/use-followed-change";
// local imports
import { CreateUpdateModuleModal } from "./modal";
import { ModulesPageContext, type ModulesPage } from "./modules-page";
import { MODULES } from "./planned-modules";

type Props = {
  workspaceSlug: string;
  projectId: string;
  children: ReactNode;
};

/**
 * The host, on a page of a project's modules (their list, their archive, a module's own page), of what a module's
 * quick actions open and follow (P6a spec 2.7, as CycleActionsHost for cycles): the dialogs that change, archive or
 * delete a module, and the page's lifetime, by which its restore is followed. They are the page's, not the row's: a
 * deletion, an archive or a restore takes the module's row away as nerve confirms it (a change too, a rename the page's
 * search no longer finds, say), before the page follows nerve's answer; the host stays, so its dialog closes and says
 * so, and the page goes where the change takes it. Each follows the answer only in the session it was sent in
 * (useFollowedChange), and while the page is the one shown: mounted by the page, the host goes with it (a Back, another
 * project), and nerve's late answer then reaches the store alone.
 */
export function ModuleActionsHost(props: Props) {
  const { workspaceSlug, projectId, children } = props;
  // hooks
  const { subject: module, open, close, isOpen } = useDialogs<PlannedDialog, Module>();
  const pageMounted = useMounted();
  // the page as its rows have it, the same for its lifetime
  const page = useMemo<ModulesPage>(() => ({ openDialog: open, pageMounted }), [open, pageMounted]);
  const ofProject = { handleClose: close, workspaceSlug, projectId };

  return (
    <ModulesPageContext.Provider value={page}>
      {children}
      <CreateUpdateModuleModal {...ofProject} isOpen={isOpen("edit")} moduleId={module?.id} />
      <ArchivePlannedDialog {...ofProject} domain={MODULES} isOpen={isOpen("archive")} planned={module} />
      <DeletePlannedDialog {...ofProject} domain={MODULES} isOpen={isOpen("delete")} planned={module} />
    </ModulesPageContext.Provider>
  );
}
