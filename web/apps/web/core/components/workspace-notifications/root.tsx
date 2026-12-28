/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EmptyStateCompact } from "@nerve/propel/empty-state";
import { setToast, TOAST_TYPE } from "@nerve/propel/toast";
// components
import { EmbedClose, UNDER_EMBED_CLOSE } from "@/components/common/embed-close";
import { useLeave } from "@/components/common/leave-guard";
import { IntakeContentRoot } from "@/components/intake/content";
import { useIssueOperations } from "@/components/issues/issue-detail/use-issue-operations";
import { DetailResourceError } from "@/components/issues/issue-detail-widgets/resource-error";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { usePeekIssueRead } from "@/components/issues/peek-overview/use-peek-issue-read";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { useUserPermissions } from "@/hooks/store/user";
import { useProjectLabelsRead } from "@/hooks/use-project-labels-read";
import { useProjectRead } from "@/hooks/use-project-read";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useSession } from "@/lib/auth/use-session";
import { problemMessageKey } from "@/lib/error-messages";
import { inIntake } from "@/lib/intake/status";
import { rereadOvertaken, useReread } from "@/lib/overtaken-read";
import { OWN_READ, useOwnRead } from "@/lib/use-own-read";
// local imports
import { useNotificationLanding } from "./landing";
import type { NotificationSelection } from "./page-state";
import { useNotificationPageState } from "./page-state";
import { NotificationsLoader } from "./sidebar/loader";

/** The preview's region, focusable from script (the landing's last place): its ring inside its edge, as the list's. */
const REGION = "focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-accent-strong";

/**
 * The notifications page's preview (P4 spec 2.6, R12), a region named so beside the list: that nothing is selected, or
 * the selected notification's work item (NotificationPreview), one notification's at a time. It holds the page's
 * landing (useNotificationLanding, P5b R26), which its preview's leaving never unmounts, its region the landing's last
 * place. The page leaving clears the peek it set (W6).
 */
export const NotificationsRoot = observer(function NotificationsRoot() {
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const { selected } = useNotificationPageState();
  const { setPeekIssue } = useIssueDetail();
  const landing = useNotificationLanding();
  useEffect(() => () => setPeekIssue(undefined), [setPeekIssue]);

  return (
    <section
      ref={landing.preview}
      tabIndex={-1}
      aria-label={t("notification.a11y.preview")}
      className={`size-full ${REGION}`}
    >
      {!workspace || !selected ? (
        <div className="flex size-full items-center justify-center">
          <EmptyStateCompact assetKey="unknown" assetClassName="size-20" />
        </div>
      ) : (
        <NotificationPreview
          key={selected.notificationId}
          workspace={workspace}
          selected={selected}
          leave={() => landing.leave(selected.notificationId)}
        />
      )}
    </section>
  );
});

type PreviewProps = {
  workspace: { id: string; slug: string };
  selected: NotificationSelection;
  /** Leaves the notification, through the page's landing (R26). */
  leave: () => void;
};

/**
 * The preview of the selected notification: its work item (NotificationContent) under its one Close, the same button
 * through all that comes to, so that a press begun on it as the work item is read ends on it still. Below 768 px the
 * list has no width while a notification is selected, and nothing else leaves it. It leaves the notification through
 * the page's landing (R26), asking first about input held in what is shown, which leaves it its room.
 */
const NotificationPreview = observer(function NotificationPreview(props: PreviewProps) {
  const leavePreview = useLeave();
  return (
    <div className="relative size-full">
      <EmbedClose onClose={() => leavePreview({ kind: "preview" }, props.leave)} />
      <NotificationContent {...props} />
    </div>
  );
});

/**
 * The selected notification's work item, scoped to the notification. It shows only once the caller's role in the work
 * item's project is known: a project he holds no role in (an archived one's, which the workspace's list leaves out) is
 * read first (useProjectRead), and the preview says it is loading meanwhile; each preview judges by its own read, never
 * by an answer SWR keeps from an earlier one (whole-branch m1). Once that read settles and he still has no role (nerve
 * refuses it: he has left the project, or nerve was not reached; or it gives the project but no role in it), the
 * selection is cleared and a toast says why: never a blank pane (re-93 I4). With his role, the work item is the
 * generation's (P5b R27): his permissions in the project and his login, a new one judging it anew
 * (NotificationWorkItem).
 */
const NotificationContent = observer(function NotificationContent(props: PreviewProps) {
  const { workspace, selected } = props;
  const { t } = useTranslation();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const { loginId } = useSession();
  const { clearSelection } = useNotificationPageState();
  const refusalToast = useRefusalToast();
  const { notificationId, projectId } = selected;
  const identity = usePermissionIdentity(workspace.slug, projectId);
  const readable = getProjectRoleByWorkspaceSlugAndProjectId(workspace.slug, projectId) !== undefined;
  const read = useProjectRead(readable ? undefined : projectId, OWN_READ);
  const { settled } = useOwnRead(read, !readable);
  // this preview's read settled and the caller has no role still: refused, or answered without one
  const unreadable = !readable && settled && (read.error !== undefined || read.data !== undefined);
  useReread(rereadOvertaken(read, settled && !readable));
  // whether the preview has said why it cannot show the work item, which it says once
  const said = useRef(false);

  useEffect(() => {
    if (!unreadable || said.current) return;
    said.current = true;
    if (read.error !== undefined) refusalToast(read.error);
    else
      setToast({ type: TOAST_TYPE.ERROR, title: t("toast.error"), message: t(problemMessageKey("issue.not_found")) });
    clearSelection(notificationId);
  }, [unreadable, read.error, refusalToast, t, clearSelection, notificationId]);

  if (!readable) return <PreviewLoading />;
  return <NotificationWorkItem key={JSON.stringify([identity, loginId])} {...props} />;
});

/** How the preview shows the work item, judged once by its own read: a peek at it, or its intake's detail embedded. */
type Judgement = "peek" | "embed";

/**
 * The selected notification's work item (P5b spec 2.5, R16, R17, R27): until its preview has judged how to show it, the
 * judging (NotificationJudgement); then, one in the intake embeds its intake's detail (IntakeContentRoot, the embed's
 * port: its leave the page's landing's), never setting the peek; any other is peeked at (embedded in the page, scoped
 * to the notification; what closes it, as its archiving does or the deletion of the work item it shows, leaves it too).
 * Either way it reads the project's labels, which no project's pages around the preview read, for the work item's
 * labels to show (useProjectLabelsRead, P5b T9). The judgement is held here alone: the judging unmounts as it is made,
 * its read leaving the work item's key, so that nothing judges again (the work item accepted in the embed stays
 * embedded, with its unsent input) and the peek's hook, the key's only one, reads it as on every other page (as the
 * browser reconnects, and by its retry). A new generation, NotificationPreview's key for it, judges anew.
 */
const NotificationWorkItem = observer(function NotificationWorkItem(props: PreviewProps) {
  const { workspace, selected, leave } = props;
  const { notificationId, issueId, projectId } = selected;
  const { peekIssue, setPeekIssue, rootIssueStore: root } = useIssueDetail();
  const region = useRef<HTMLElement>(null);
  const [judged, setJudged] = useState<Judgement>();
  useProjectLabelsRead(projectId);
  useEffect(() => {
    if (judged === "peek") setPeekIssue({ workspaceSlug: workspace.slug, projectId, issueId });
  }, [judged, workspace.slug, projectId, issueId, setPeekIssue]);
  // the work item last peeked at here: the notification's, or one opened from it
  const peeked = useRef<string>(undefined);
  useEffect(() => {
    if (judged !== "peek") return;
    if (peekIssue) peeked.current = peekIssue.issueId;
    else if (peeked.current !== undefined && root.issues.isGone(peeked.current)) leave();
  }, [judged, peekIssue, root, leave]);

  if (judged === "embed")
    return (
      <IntakeContentRoot
        workspaceSlug={workspace.slug}
        projectId={projectId}
        intakeIssueId={issueId}
        selection={{ kind: "embed", leave, region }}
      />
    );
  if (judged === "peek")
    return (
      <IssuePeekOverview
        hostScope={JSON.stringify(["notification", workspace.slug, notificationId])}
        embedIssue
        embedRemoveCurrentNotification={leave}
      />
    );
  return <NotificationJudgement {...props} judge={setJudged} />;
});

/**
 * How the preview shows the selected notification's work item, judged by a read of its own (P5b R16, R27; O-1 乙): the
 * peek's read (usePeekIssueRead, the same key, so that a peek mounting right after joins it: one read, as SWR dedupes,
 * re-95 O2), its mount and reconnect reads off, made by mutate as it mounts, so that an answer SWR keeps from an
 * earlier read is never taken for its own; until it settles, it says it is loading. At its first success, the work item
 * as the stores hold it is judged (judge): one in the intake (pending, snoozed, declined, a duplicate) embedded, any
 * other (accepted, never submitted) peeked at. A read that fails shows its own failure, its retry reading again, judged
 * once settled. An answer of another session or other permissions (SessionChangedError) is no failure: the work item as
 * held is judged, the generation that follows judging it anew.
 */
const NotificationJudgement = observer(function NotificationJudgement(
  props: PreviewProps & { judge: (judgement: Judgement) => void }
) {
  const { workspace, selected, judge } = props;
  const { issueId, projectId } = selected;
  const { rootIssueStore: root } = useIssueDetail();
  const { fetch } = useIssueOperations(workspace.slug, projectId, issueId);
  const read = usePeekIssueRead({ workspaceSlug: workspace.slug, projectId, issueId }, fetch, OWN_READ);
  const { settled } = useOwnRead(read);
  const failure = settled && !(read.error instanceof SessionChangedError) ? read.error : undefined;
  const judgement =
    settled && failure === undefined
      ? inIntake(root.issues.getIssueDetailById(issueId))
        ? "embed"
        : "peek"
      : undefined;
  useEffect(() => {
    if (judgement !== undefined) judge(judgement);
  }, [judgement, judge]);

  if (failure !== undefined)
    return (
      <div className={UNDER_EMBED_CLOSE}>
        <DetailResourceError
          error={failure}
          retry={() => read.mutate()}
          workspaceSlug={workspace.slug}
          projectId={projectId}
          issueId={issueId}
        />
      </div>
    );
  return <PreviewLoading />;
});

/** The preview while it reads, the project or the work item (P4 spec 2.6; P5b R16), under its Close. */
function PreviewLoading() {
  return (
    <div className={UNDER_EMBED_CLOSE}>
      <NotificationsLoader />
    </div>
  );
}
