/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useMemo, type ReactNode } from "react";
// nerve imports
import type { Cycle } from "@nerve/api-client";
// components
import { ArchivePlannedDialog, DeletePlannedDialog } from "@/components/planning/planned-dialogs";
// hooks
import { useDialogs } from "@/hooks/use-dialogs";
import { useMounted } from "@/hooks/use-followed-change";
// local imports
import { CyclesPageContext, type CycleDialog, type CyclesPage } from "./cycles-page";
import { CycleCreateUpdateModal } from "./modal";
import { CYCLES } from "./planned-cycles";
import { TransferIssuesModal } from "./transfer-issues-modal";

type Props = {
  workspaceSlug: string;
  projectId: string;
  children: ReactNode;
};

/**
 * The host, on a page of a project's cycles (their list, their archive, a cycle's own page), of what a cycle's quick
 * actions and its transfer open and follow (P5a spec 2.5): the dialogs that change, archive or delete a cycle or
 * transfer its unfinished work items, and the page's lifetime, by which its restore is followed. They are the page's,
 * not the row's: a deletion, an archive or a restore takes the cycle's row away as nerve confirms it (a change of days
 * too, that makes a cycle current; a transfer, the row's way to it, as the store reads its counts again), before the
 * page follows nerve's answer; the host stays, so its dialog closes and says so, and the page goes where the change
 * takes it. Each follows the answer only in the session it was sent in (useFollowedChange), and while the page is the one
 * shown: mounted by the page, the host goes with it (a Back, another project), and nerve's late answer then reaches the
 * store alone.
 */
export function CycleActionsHost(props: Props) {
  const { workspaceSlug, projectId, children } = props;
  // hooks
  const { subject: cycle, open, close, isOpen } = useDialogs<CycleDialog, Cycle>();
  const pageMounted = useMounted();
  // the page as its rows have it, the same for its lifetime
  const page = useMemo<CyclesPage>(() => ({ openDialog: open, pageMounted }), [open, pageMounted]);
  const ofProject = { handleClose: close, workspaceSlug, projectId };

  return (
    <CyclesPageContext.Provider value={page}>
      {children}
      <CycleCreateUpdateModal {...ofProject} isOpen={isOpen("edit")} cycleId={cycle?.id} />
      <ArchivePlannedDialog {...ofProject} domain={CYCLES} isOpen={isOpen("archive")} planned={cycle} />
      <DeletePlannedDialog {...ofProject} domain={CYCLES} isOpen={isOpen("delete")} planned={cycle} />
      <TransferIssuesModal isOpen={isOpen("transfer")} handleClose={close} cycle={cycle} projectId={projectId} />
    </CyclesPageContext.Provider>
  );
}
