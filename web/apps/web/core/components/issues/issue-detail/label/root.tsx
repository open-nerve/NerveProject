/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useLabelChanges, type IssueLabelCreation } from "@/components/labels/use-label-changes";
import { useDetailCommand } from "../use-issue-operations";
import { usePermissionScope } from "@/hooks/use-permission-scope";

// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { LabelList } from "./label-list";
import { IssueLabelSelectRoot } from "./select/root";

export type TIssueLabel = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

export type TLabelOperations = {
  /**
   * Puts the label on the work item, or takes it off; nothing while its last change is on its way.
   */
  change: (labelId: string, on: boolean) => Promise<void>;
  /** The labels whose change is on its way. */
  changing: ReadonlySet<string>;
  create: IssueLabelCreation;
};

export function IssueLabel(props: TIssueLabel) {
  return <IssueLabelContent key={JSON.stringify([props.workspaceSlug, props.projectId, props.issueId])} {...props} />;
}
const IssueLabelContent = observer(function IssueLabelContent(props: TIssueLabel) {
  const { workspaceSlug, projectId, issueId, disabled = false } = props;
  const capture = usePermissionScope(workspaceSlug, projectId, issueId, true);
  const { create } = useLabelChanges(capture);
  const run = useDetailCommand(workspaceSlug, projectId, issueId);
  // hooks
  const {
    rootIssueStore: root,
    issue: { getIssueById },
  } = useIssueDetail();

  const issue = getIssueById(issueId);

  const labelOperations: TLabelOperations = {
    change: async (labelId, on) => {
      if (root.sends.of(issueId).has(labelId)) return;
      const labels = on ? { add: [labelId] } : { remove: [labelId] };
      await run(() => root.writes.changeIssue(issueId, { labels }, root.scope(workspaceSlug, projectId)));
    },
    changing: root.sends.of(issueId),
    create: (data, underField, done) => create(projectId, data, underField, done),
  };

  return (
    <div className="relative flex min-h-7.5 w-full flex-wrap items-center gap-1 px-2">
      <LabelList values={issue?.label_ids || []} labelOperations={labelOperations} disabled={disabled} />

      {!disabled && (
        <IssueLabelSelectRoot
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issueId}
          values={issue?.label_ids || []}
          labelOperations={labelOperations}
        />
      )}
    </div>
  );
});
