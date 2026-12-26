/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useLabelChanges, type IssueLabelCreation } from "@/components/labels/use-label-changes";
import { useDetailCommand } from "../use-issue-operations";
import { useDetailScope } from "../../issue-detail-widgets/use-detail-scope";

// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useSends } from "@/hooks/use-sends";
// types
import { LabelList, IssueLabelSelectRoot } from "./";
// TODO: Fix this import statement, as core should not import from ee

export type TIssueLabel = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

export type TLabelOperations = {
  /**
   * Puts the label on the work item, or takes it off. The request names all its labels, so it is made in its turn, of
   * those it then has: not of those shown as the user pressed, which would undo a change still out before it.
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
  const { sending, send } = useSends();
  const capture = useDetailScope(workspaceSlug, projectId, issueId, true);
  const { create } = useLabelChanges(capture);
  const run = useDetailCommand(workspaceSlug, projectId, issueId);
  // hooks
  const {
    rootIssueStore: root,
    issue: { getIssueById },
  } = useIssueDetail();

  const issue = getIssueById(issueId);

  const labelOperations: TLabelOperations = {
    change: (labelId, on) =>
      send(labelId, () =>
        run(() =>
          root.writes.updateIssue(
            issueId,
            ({ label_ids }) => ({
              label_ids: on ? [...new Set([...label_ids, labelId])] : label_ids.filter((id) => id !== labelId),
            }),
            undefined,
            root.scope(workspaceSlug, projectId)
          )
        )
      ),
    changing: sending,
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
