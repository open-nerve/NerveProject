/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { ISSUE_RELATION_OPTIONS } from "@/components/relations";
// local imports
import { IssueAttachments } from "./attachments/root";
import { LinksCollapsible } from "./links";
import { RelationsCollapsible } from "./relations";
import { SubIssuesCollapsible } from "./sub-issues";
import { WidgetSection } from "./widget-section";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

export const IssueDetailWidgetCollapsibles = observer(function IssueDetailWidgetCollapsibles(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  // store hooks
  const {
    issue: { getIssueById },
    subIssues: { subIssuesByIssueId },
    relation: { getRelationsByIssueId, getRelationCountByIssueId },
  } = useIssueDetail();
  // derived values
  const issue = getIssueById(issueId);
  // Neither is there while it has not been read: a section is given what it shows, and is not drawn without it. The page
  // reads both as it opens, and says a failure of that itself, in place of the work item.
  const subIssueIds = subIssuesByIssueId(issueId);
  const relations = getRelationsByIssueId(issueId);
  const issueRelationsCount = getRelationCountByIssueId(issueId, ISSUE_RELATION_OPTIONS);
  // render conditions
  const shouldRenderLinks = !!issue?.link_count && issue?.link_count > 0;

  return (
    <div className="flex flex-col">
      <IssueAttachments issueId={issueId} disabled={disabled} />
      <WidgetSection entries="sub-issues">
        {!!subIssueIds?.length && (
          <SubIssuesCollapsible
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issueId}
            subIssueIds={subIssueIds}
            disabled={disabled}
          />
        )}
      </WidgetSection>
      <WidgetSection entries="relations">
        {relations && issueRelationsCount > 0 && (
          <RelationsCollapsible
            workspaceSlug={workspaceSlug}
            issueId={issueId}
            relations={relations}
            disabled={disabled}
          />
        )}
      </WidgetSection>
      <WidgetSection entries="links">
        {shouldRenderLinks && (
          <LinksCollapsible workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} disabled={disabled} />
        )}
      </WidgetSection>
    </div>
  );
});
