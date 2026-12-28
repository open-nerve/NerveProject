/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "@nerve/i18n";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useFailedChangeToast } from "./use-refusal-toast";
import { isRefusal, isUnanswered } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import type { IssueRootStore } from "@/store/issue/root.store";
import type { OwnRole } from "@/store/permission-reads";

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

/**
 * Tells, whenever it is asked, whether the session and the user's permission in the projects are still those of now, and
 * whether what a change is made in now is still before the user, as shown says of it. Not once they sign out, though the
 * page is there: that waits for the change to be answered, and then only the toasts are left.
 */
function sinceNow(
  root: IssueRootStore,
  workspaceID: string | undefined,
  projectIDs: readonly string[],
  shown: () => boolean,
  member: OwnRole = true
) {
  const inSession = sessionGuard();
  return {
    inSession: () => root.active && inSession(),
    permitted: root.permissionReads.since(workspaceID, projectIDs, member),
    shown: () => shown() && !root.rootStore.user.signingOut,
  };
}
const nowhere = () => false;

/** What hears why nerve refused a change: tell, while what it was made in is shown, else late; never when it may not be. */
const hears =
  (still: ReturnType<typeof sinceNow>, tell: (error: unknown) => void, late: (error: unknown) => void) =>
  (error: unknown) => {
    if (!still.inSession() || error instanceof SessionChangedError) return;
    if (still.shown()) tell(error);
    else if (still.permitted()) late(error);
  };

/**
 * Gives, for a change of a work item as it is sent, what hears why nerve refused it. While what the change was made in
 * is shown, that says so: by tell, or else in a toast. The user may leave it without waiting, a row by scrolling alone,
 * and the change goes on: nothing is left there to say so then, and the toast names the work item. So it always does for
 * a change without shown: a row's command, a drop, and a change of one work item in the details of another, where a
 * toast that names none leaves open which is meant. A change is not spoken of once its session is over, or the user's
 * permission is no longer the one it was sent under.
 */
export function useRefusedChange() {
  const { rootIssueStore: root } = useIssueDetail();
  const refuse = useFailedChangeToast();
  const refuseLate = useFailedChangeToast(
    "content_files.input.not_saved.change",
    "content_files.input.not_known.change"
  );
  return useCallback(
    (issueId: string, shown: () => boolean = nowhere, tell: (error: unknown) => void = refuse) => {
      const issue = root.issues.held(issueId);
      const still = sinceNow(root, issue?.workspace_id, issue ? [issue.project_id] : [], shown);
      return hears(still, tell, (error) => {
        const name = numberOf(root, issueId);
        if (name) refuseLate(error, { name });
      });
    },
    [root, refuse, refuseLate]
  );
}

/** What has no number to be told of by, and what the toast says did not come of it. */
const BY_TITLE = {
  /** A work item's creation. */
  issue: ["content_files.input.not_saved.issue", "content_files.input.not_known.issue"],
  /** A draft's creation and its changes. */
  draft: ["content_files.input.not_saved.draft", "content_files.input.not_known.draft"],
  /** A draft's publication. */
  publish: ["content_files.input.not_saved.publish", "content_files.input.not_known.publish"],
} as const;

/**
 * Gives, for what a form sends of a work item that has no number yet, what hears why nerve refused it, by the rule of a
 * change (useRefusedChange). What the user wrote went with the form, so the toast says at least its title.
 */
export function useRefusedByTitle(what: keyof typeof BY_TITLE) {
  const { t } = useTranslation();
  const { rootIssueStore: root } = useIssueDetail();
  const refuse = useFailedChangeToast();
  const refuseLate = useFailedChangeToast(...BY_TITLE[what]);
  return (
    title: string | undefined,
    /** The workspace, and the project it is made in; none for a draft, whose project has no say in it. */
    of: { workspaceSlug: string; projectID?: string },
    shown: () => boolean,
    tell: (error: unknown) => void = refuse
  ) => {
    const workspace = root.rootStore.workspaceRoot.getWorkspaceBySlug(of.workspaceSlug);
    const name = title?.trim() || t("workspace_draft_issues.untitled");
    const still = of.projectID
      ? sinceNow(root, workspace?.id, [of.projectID], shown)
      : sinceNow(root, workspace?.id, [], shown, "alone");
    return hears(still, tell, (error) => refuseLate(error, { name }));
  };
}

/**
 * Gives, for the work items added to a page as they are sent, each by a change of its own, what hears which of them
 * nerve refused, and says in one toast why the first was. The dialog they were chosen in keeps them chosen while it is
 * shown; after that the toast tells how many they are too, by the rule of a single change (useRefusedChange), and
 * another how many nobody knows of.
 */
export function useRefusedAdditions() {
  const { rootIssueStore: root } = useIssueDetail();
  const refuse = useFailedChangeToast();
  const refuseLate = useFailedChangeToast("issue.select.not_added", "issue.select.not_known_added");
  return (workspaceID: string | undefined, projectIDs: readonly string[], shown: () => boolean) => {
    const still = sinceNow(root, workspaceID, projectIDs, shown);
    return (failures: readonly { id: string; error: unknown }[]) => {
      if (!still.inSession()) return;
      if (still.shown()) {
        if (failures[0]) refuse(failures[0].error);
        return;
      }
      const left = failures.filter(({ id }) => !root.issues.isGone(id));
      const unknown = left.filter(({ error }) => isUnanswered(error));
      const refused = left.filter(({ error }) => !isUnanswered(error));
      for (const [first, ...others] of [refused, unknown])
        if (first && still.permitted()) refuseLate(first.error, { count: others.length + 1 });
    };
  };
}

/**
 * Says in a toast on which work item nerve refused to save a title, a description or a comment, once the user has left
 * the detail it was written in: what was sent goes on without asking them to stay (useLeaveConfirmation), and nothing is
 * left there to say so. While the detail is shown, it says so itself (useIssueOperations, the comment's form).
 */
export function useLateRefusal(root: IssueRootStore, issueId: string) {
  const title = useFailedChangeToast("content_files.input.not_saved.title", "content_files.input.not_known.title");
  const description = useFailedChangeToast(
    "content_files.input.not_saved.description",
    "content_files.input.not_known.description"
  );
  const comment = useFailedChangeToast("content_files.input.not_saved.comment");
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
