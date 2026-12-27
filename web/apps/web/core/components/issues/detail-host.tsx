/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useMemo, type ReactNode } from "react";
import { observer } from "mobx-react";
import { IssueDetailModalContext, useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { isUnavailable } from "@/lib/api-error";
import { useLeaveConfirmation, type Leaving } from "@/components/common/leave-guard";
import { IssueDetailInputContext } from "@/hooks/issue-detail/use-issue-detail-input";
import { IssueDetailInputState } from "@/hooks/issue-detail/detail-input-state";
import { useLateRefusal } from "@/hooks/use-late-refusal";
import { IssueDetailModals } from "@/hooks/issue-detail/detail-modals";

let nextHost = 0;

/** A navigation that keeps the path, to another query or anchor, stays on the page and its details. */
export const endsWithPage = (leaving: Leaving) =>
  leaving.kind === "page" && leaving.from.pathname !== leaving.to.pathname;

export const IssueDetailHost = observer(function IssueDetailHost({
  workspaceSlug,
  projectId,
  issueId,
  endsWith = endsWithPage,
  children,
}: {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** Which leavings end this detail, and with it the input kept here: a function of the module's, not a render's. */
  endsWith?: (leaving: Leaving) => boolean;
  children: ReactNode;
}) {
  const { rootIssueStore: root, openWidget } = useIssueDetail();
  const workspace = root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
  // What was typed under one permission is saved under no other (useIssueOperations), so each change of it starts a new
  // owner. This alone tells of one that the work item does not: it stays as it was where the user's role in the
  // workspace alone has changed, and while it is being read again nobody knows yet whether it is gone.
  const identity = usePermissionIdentity(workspaceSlug, projectId, { member: true });
  const error = root.verification.getError(issueId);
  const present = !!root.issues.getIssueById(issueId);
  // A terminal canonical conclusion starts a new empty owner; one that may still change preserves this owner.
  const unavailable = isUnavailable(error) || (!present && !root.verification.isUnsettled(issueId));
  const workspaceID = workspace?.id ?? "";
  const scope = JSON.stringify([workspaceSlug, workspaceID, projectId, issueId, identity, unavailable]);
  const refusedLate = useLateRefusal(root, issueId);
  const owner = useMemo(
    () => ({
      root,
      scope,
      key: nextHost++,
      inputs: new IssueDetailInputState(root, workspaceID, projectId, issueId, refusedLate),
    }),
    [root, scope, workspaceID, projectId, issueId, refusedLate]
  );
  // Dialogs are drawn in the body, which is withdrawn once the work item could not be read again, and their forms end
  // with it. Their switches end there too, so the body shown again opens none of them; only the input kept above
  // outlives the withdrawal.
  const body = useMemo(
    () => ({ owner, present, modals: new IssueDetailModals(openWidget) }),
    [owner, present, openWidget]
  );
  const { inputs } = owner;
  const { modals } = body;
  useLayoutEffect(() => {
    inputs.activate();
    return inputs.deactivate;
  }, [inputs]);
  useLayoutEffect(() => {
    modals.activate();
    return modals.retire;
  }, [modals]);
  // Asked here, not by the body, which is withdrawn while the input it had is kept.
  useLeaveConfirmation(inputs, endsWith);
  // Remount editor/dropdowns and child-local edit/delete payloads at the same boundary.
  return (
    <IssueDetailModalContext.Provider key={owner.key} value={modals}>
      <IssueDetailInputContext.Provider value={inputs}>{children}</IssueDetailInputContext.Provider>
    </IssueDetailModalContext.Provider>
  );
});
