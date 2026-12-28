/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useNextPage } from "@/hooks/use-next-page";
import { usePermissionIdentity } from "@/hooks/use-permission-identity";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { useWorkspaceLabelCatalog } from "@/hooks/use-workspace-label-catalog";
import { toFirstNew } from "@/lib/focus";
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
  const list = useRef<HTMLDivElement>(null);
  const nextPage = useNextPage({
    reading: !!drafts.getLoader(ws),
    load: () => void drafts.fetchIssues(ws, true).catch(() => undefined),
    onward: toFirstNew(() => list.current?.querySelectorAll("[data-issue-id]")),
  });
  const page = (
    <div ref={list} className="relative" key={identity}>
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
        <PlainButton
          {...nextPage}
          className="h-11 w-full border-b border-subtle bg-surface-1 p-3 text-left text-accent-primary off:cursor-wait"
        >
          {t("common.load_more")} &darr;
        </PlainButton>
      )}
    </div>
  );
  return (
    <>
      {!rows && isLoading ? <WorkspaceDraftIssuesLoader items={14} /> : page}
      {dialog && <CreateUpdateIssueModal {...dialog} isOpen onClose={() => setDialog(undefined)} />}
    </>
  );
});
