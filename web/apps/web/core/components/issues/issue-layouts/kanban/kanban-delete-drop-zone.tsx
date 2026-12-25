/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { useTranslation } from "@nerve/i18n";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useKanbanView } from "@/hooks/store/use-kanban-view";
import { useUserPermissions } from "@/hooks/store/user";
// helpers
import { getSourceFromDropPayload } from "../group-drop";

type Props = {
  onRequestDelete: (workItemId: string | undefined) => void;
};

// Isolated from BaseKanBanRoot so a drag start/end re-renders only this banner, not the whole board. It is offered, and
// takes a drop, only while the card dragged is of a work item the caller may delete.
export const KanbanDeleteDropZone = observer(function KanbanDeleteDropZone({ onRequestDelete }: Props) {
  const { t } = useTranslation();
  // refs
  const deleteAreaRef = useRef<HTMLDivElement | null>(null);
  // states
  const [isDragOverDelete, setIsDragOverDelete] = useState(false);
  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const { draggedIssueId } = useKanbanView();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { canDeleteIssue } = useUserPermissions();
  const isDeletable = useCallback(
    (issueId: unknown) => {
      const issue = typeof issueId === "string" ? getIssueById(issueId) : undefined;
      return !!issue && canDeleteIssue(workspaceSlug, issue);
    },
    [canDeleteIssue, getIssueById, workspaceSlug]
  );
  const isOffered = isDeletable(draggedIssueId);

  useEffect(() => {
    const element = deleteAreaRef.current;
    if (!element) return;

    return combine(
      dropTargetForElements({
        element,
        canDrop: ({ source }) => isDeletable(source.data.id),
        getData: () => ({ groupId: "issue-trash-box", type: "DELETE" }),
        onDragEnter: () => setIsDragOverDelete(true),
        onDragLeave: () => setIsDragOverDelete(false),
        onDrop: (payload) => {
          setIsDragOverDelete(false);
          const source = getSourceFromDropPayload(payload);
          if (!source) return;
          onRequestDelete(source.id);
        },
      })
    );
  }, [isDeletable, onRequestDelete]);

  return (
    // Between the top bar and the columns' headings, so that all three show, and over the peek of the card dragged, which
    // stays open. While it is not offered it is there all the same, transparent: what is under it takes the presses.
    <div
      className={`fixed left-1/2 -translate-x-1/2 ${
        isOffered ? "z-[26]" : "pointer-events-none"
      } top-11 mx-3 flex w-72 items-center justify-center`}
      ref={deleteAreaRef}
    >
      <div
        className={`${
          isOffered ? `opacity-100` : `opacity-0`
        } flex w-full items-center justify-center rounded-sm border-2 border-danger-strong/20 bg-surface-1 px-3 py-4 text-11 font-medium text-danger-primary italic ${
          isDragOverDelete ? "bg-danger-primary blur-2xl" : ""
        } transition duration-300`}
      >
        {t("issue.drag.drop_to_delete")}
      </div>
    </div>
  );
});
