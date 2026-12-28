/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useContentView } from "@/hooks/use-content-assets";
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
import { StoreContext } from "@/hooks/store/store-context";
import { Attachments } from "@/components/assets/attachments/root";
import type { AttachmentResource } from "@/store/asset/attachment-resource";
import type { ContentView } from "@/store/asset/content-view";
/** The height that the collapsible panel slides to, in its style; "auto" once it is open. */
const PANEL_HEIGHT = "--collapsible-panel-height";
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
  const content = useRef<HTMLDivElement>(null);
  // The panel measures what is in it once, as it starts to slide open: that is before the resource is held here, and
  // before its files are read. What comes in meanwhile has it slide on to the height it then has.
  useLayoutEffect(() => {
    const panel = content.current?.closest<HTMLElement>(`[style*="${PANEL_HEIGHT}"]`);
    if (!content.current || !panel) return;
    const growth = new ResizeObserver(() => {
      if (panel.style.getPropertyValue(PANEL_HEIGHT) !== "auto")
        panel.style.setProperty(PANEL_HEIGHT, `${panel.scrollHeight}px`);
    });
    growth.observe(content.current);
    return () => growth.disconnect();
  }, []);
  return (
    <div ref={content}>
      {view?.current && held?.view === view && (
        <Attachments
          view={view}
          resource={held.resource}
          readOnly={disabled}
          onDialogOpened={modals.retainContentDialog}
        />
      )}
    </div>
  );
});
