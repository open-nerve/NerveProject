/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useMemo, type ReactNode } from "react";
import { observer } from "mobx-react";
import type { IIssueDisplayProperties } from "@nerve/types";
import { listPageOf } from "@/hooks/list-pages";
import { usePageIssueFilters } from "@/hooks/store/use-page-issue-filters";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { useIssuesActions } from "@/hooks/use-issues-actions";
import type { ListLayoutProps, TRenderQuickActions } from "./list/list-view-types";
import { RowCapabilitiesContext, type RowCapabilities } from "./row-capabilities-context";

const NOTHING_SHOWN: IIssueDisplayProperties = {};

type Props = {
  QuickActions: ListLayoutProps["QuickActions"];
  canEditProperties: RowCapabilities["canEditProperties"];
  children: ReactNode;
};

/**
 * Gives the rows of the list page in the route what they may do. The rows are drawn again as one of these is another
 * one, not as the list is: each stays the same while the page, the caller's role and the properties shown do. It holds
 * the whole layout, not its rows alone: what a row sent goes on (the page's progress is read again) once the row, the
 * list's last, has left.
 */
export const RowCapabilitiesProvider = observer(function RowCapabilitiesProvider(props: Props) {
  const { QuickActions, canEditProperties, children } = props;
  const storeType = listPageOf(useIssueStoreType());
  const displayProperties = usePageIssueFilters(storeType)?.displayProperties ?? NOTHING_SHOWN;
  const { updateIssue, removeIssue, removeIssueFromView, archiveIssue, restoreIssue } = useIssuesActions(storeType);

  const quickActions: TRenderQuickActions = useCallback(
    ({ issue, parentRef, customActionButton, placement, portalElement }) => (
      <QuickActions
        parentRef={parentRef}
        customActionButton={customActionButton}
        issue={issue}
        handleDelete={async () => removeIssue(issue.project_id, issue.id)}
        handleRemoveFromView={removeIssueFromView && (async () => removeIssueFromView(issue.project_id, issue.id))}
        handleArchive={async () => archiveIssue && archiveIssue(issue.project_id, issue.id)}
        handleRestore={async () => restoreIssue && restoreIssue(issue.project_id, issue.id)}
        portalElement={portalElement}
        readOnly={!canEditProperties(issue.project_id ?? undefined)}
        placements={placement}
      />
    ),
    [QuickActions, canEditProperties, removeIssue, removeIssueFromView, archiveIssue, restoreIssue]
  );
  const capabilities = useMemo(
    () => ({ displayProperties, canEditProperties, updateIssue, quickActions }),
    [displayProperties, canEditProperties, updateIssue, quickActions]
  );

  return <RowCapabilitiesContext.Provider value={capabilities}>{children}</RowCapabilitiesContext.Provider>;
});
