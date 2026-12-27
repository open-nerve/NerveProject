/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext, useLayoutEffect, useState } from "react";
import { observer } from "mobx-react";
import { useContentView } from "@/hooks/use-content-assets";
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
import { StoreContext } from "@/hooks/store/store-context";
import { Attachments } from "@/components/assets/attachments/root";
import type { AttachmentResource } from "@/store/asset/attachment-resource";
import type { ContentView } from "@/store/asset/content-view";
export const IssueAttachmentsContent = observer(function IssueAttachmentsContent({
  issueId,
  disabled,
}: {
  issueId: string;
  disabled: boolean;
}) {
  const root = useContext(StoreContext);
  const issue = useIssueDetail().issue.getIssueDetailById(issueId);
  const modals = useIssueDetailModals();
  const view = useContentView(
    issue
      ? { kind: "issue", workspaceID: issue.workspace_id, projectID: issue.project_id, issueID: issue.id }
      : undefined
  );
  const [held, setHeld] = useState<{ view: ContentView; resource: AttachmentResource }>();
  useLayoutEffect(() => {
    if (!view?.current) return;
    const resource = root.asset.attachments(view);
    setHeld({ view, resource });
    return () => resource.dispose();
  }, [root, view]);
  return view?.current && held?.view === view ? (
    <Attachments view={view} resource={held.resource} readOnly={disabled} onDialogOpened={modals.retainContentDialog} />
  ) : null;
});
