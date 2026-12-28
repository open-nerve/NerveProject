/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { useWorkspaceLabelCatalog } from "@/hooks/use-workspace-label-catalog";
import { isGuest } from "@/lib/permissions";
import { useSessionSWR } from "@/lib/use-session-swr";
import { DetailResourceError } from "../issue-detail-widgets/resource-error";
import { CreateUpdateIssueModal } from "../issue-modal/modal";
import { DraftIssueBlock, type DraftDialog } from "./draft-issue-block";
import { WorkspaceDraftEmptyState } from "./empty-state";
import { WorkspaceDraftIssuesLoader } from "./loader";

export const WorkspaceDraftIssuesRoot = observer(function WorkspaceDraftIssuesRoot({
  workspaceSlug: ws,
}: {
  workspaceSlug: string;
}) {
  const { t } = useTranslation();
  const drafts = useWorkspaceDraftIssues();
  const { rootIssueStore: root } = useIssueDetail();
  if (drafts.canRead(ws)) return <Drafts workspaceSlug={ws} />;
  return isGuest(root.rootStore.workspaceRoot.getWorkspaceBySlug(ws)?.role) ? (
    <div className="grid h-full place-items-center text-secondary">
      {t("you_do_not_have_the_permission_to_access_this_page")}
    </div>
  ) : null;
});

/** The drafts, and the dialog opened from one of them, which outlives its row: that goes as its draft does elsewhere. */
const Drafts = observer(function Drafts({ workspaceSlug: ws }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const drafts = useWorkspaceDraftIssues();
  const [dialog, setDialog] = useState<DraftDialog>();
  const identity = usePermissionIdentity(ws, undefined, { member: "alone" });
  const { error, isLoading, mutate } = useSessionSWR(
    ["WORKSPACE_DRAFTS", identity, ws],
    (_identity, slug) => drafts.fetchIssues(slug),
    { dedupingInterval: 0 }
  );
  useWorkspaceLabelCatalog(ws, true);
  const rows = drafts.getDrafts(ws);
  const failure = drafts.getError(ws) ?? error;
  const isReading = !!drafts.getLoader(ws);
  const list = (
    <div className="relative" key={identity}>
      <DetailResourceError
        error={failure}
        retry={async () => {
          await drafts.retry(ws);
          await mutate(drafts.getDrafts(ws), { revalidate: false });
        }}
        workspaceSlug={ws}
        projectId={undefined}
        issueId="drafts"
      />
      {rows?.map((row) => (
        <DraftIssueBlock key={row.id} workspaceSlug={ws} issueId={row.id} openDialog={setDialog} />
      ))}
      {rows?.length === 0 && !failure && <WorkspaceDraftEmptyState workspaceSlug={ws} />}
      {drafts.hasMore(ws) && (
        <button
          type="button"
          aria-disabled={isReading || undefined}
          className="h-11 w-full border-b border-subtle bg-surface-1 p-3 text-left text-accent-primary"
          onClick={() => {
            if (!isReading) void drafts.fetchIssues(ws, true).catch(() => undefined);
          }}
        >
          {t("common.load_more")} &darr;
        </button>
      )}
    </div>
  );
  return (
    <>
      {!rows && isLoading ? <WorkspaceDraftIssuesLoader items={14} /> : list}
      {dialog && <CreateUpdateIssueModal {...dialog} isOpen onClose={() => setDialog(undefined)} />}
    </>
  );
});
