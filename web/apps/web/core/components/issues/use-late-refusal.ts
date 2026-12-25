/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { isRefusal } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import type { IssueRootStore } from "@/store/issue/root.store";

/**
 * What a toast names a work item by, once nothing is left that shows it. None once it is deleted, with its parent too,
 * or in a project that is no longer the user's: there is nothing left to save anything to.
 */
function numberOf(root: IssueRootStore, issueId: string): string | undefined {
  // While it waits to be read again it is held still, when getIssueById gives no work item.
  const issue = root.issues.isGone(issueId) ? undefined : root.issues.held(issueId);
  const identifier = issue && root.rootStore.projectRoot.project.getProjectIdentifierById(issue.project_id);
  return identifier ? `${identifier}-${issue.sequence_id}` : undefined;
}

/** Tells, whenever it is asked, whether the session and the user's permission in the projects are still those of now. */
function sinceNow(root: IssueRootStore, workspaceID: string | undefined, projectIDs: readonly string[]) {
  const inSession = sessionGuard();
  const permission = () => root.permissionReads.identity(workspaceID, projectIDs, true);
  const now = permission();
  return { inSession: () => root.active && inSession(), permitted: () => permission() === now };
}

/**
 * Gives, for a change of a work item as it is sent, what hears why nerve refused it. While what the change was made in
 * is shown, that says so: by tell, or else in a toast. The user may leave it without waiting, a row by scrolling alone,
 * and the change goes on: nothing is left there to say so then, and the toast names the work item. A change is not
 * spoken of once its session is over, or the user's permission is no longer the one it was sent under.
 */
export function useRefusedChange() {
  const { rootIssueStore: root } = useIssueDetail();
  const refuse = useRefusalToast();
  const refuseLate = useRefusalToast("content_files.input.not_saved.change");
  return (issueId: string, shown: () => boolean, tell: (error: unknown) => void = refuse) => {
    const issue = root.issues.held(issueId);
    const still = sinceNow(root, issue?.workspace_id, issue ? [issue.project_id] : []);
    return (error: unknown) => {
      if (!still.inSession() || error instanceof SessionChangedError) return;
      if (shown()) {
        tell(error);
        return;
      }
      const name = still.permitted() ? numberOf(root, issueId) : undefined;
      if (name) refuseLate(error, { name });
    };
  };
}

/**
 * Gives, for the work items added to a page as they are sent, each by a change of its own, what hears which of them
 * nerve refused once the dialog they were chosen in is closed: until then the dialog says so, and keeps them chosen.
 * One toast tells how many were not added, and why the first was not, by the rule of a single change (useRefusedChange).
 */
export function useRefusedAdditions() {
  const { rootIssueStore: root } = useIssueDetail();
  const refuse = useRefusalToast("issue.select.not_added");
  return (workspaceID: string | undefined, projectIDs: readonly string[]) => {
    const still = sinceNow(root, workspaceID, projectIDs);
    return (failures: readonly { id: string; error: unknown }[]) => {
      const refused = failures.filter(({ id }) => !root.issues.isGone(id));
      if (refused[0] && still.inSession() && still.permitted()) refuse(refused[0].error, { count: refused.length });
    };
  };
}

/**
 * Says in a toast on which work item nerve refused to save a title, a description or a comment, once the user has left
 * the detail it was written in: what was sent goes on without asking them to stay (useLeaveConfirmation), and nothing is
 * left there to say so. While the detail is shown, it says so itself (useIssueOperations, the comment's form).
 */
export function useLateRefusal(root: IssueRootStore, issueId: string) {
  const title = useRefusalToast("content_files.input.not_saved.title");
  const description = useRefusalToast("content_files.input.not_saved.description");
  const comment = useRefusalToast("content_files.input.not_saved.comment");
  const say = useRef({ title, description, comment });
  useLayoutEffect(() => {
    say.current = { title, description, comment };
  });
  // One for each work item the host shows: as it turns to another, the user leaves the one before.
  const detail = useMemo(() => {
    const inSession = sessionGuard();
    const state = { shown: false };
    const refused = (what: keyof typeof say.current, error: unknown) => {
      if (state.shown || !inSession() || error instanceof SessionChangedError) return;
      // Told that a comment was not saved that nerve has after all, the user would send it a second time.
      if (what === "comment" && !isRefusal(error)) return;
      const name = numberOf(root, issueId);
      if (name) say.current[what](error, { name });
    };
    return { state, refused };
  }, [root, issueId]);
  useLayoutEffect(() => {
    detail.state.shown = true;
    return () => {
      detail.state.shown = false;
    };
  }, [detail]);
  return detail.refused;
}
