/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { LinkOutline, RelationsOutline, ViewsOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
// nerve imports
// local imports
import { IssueLinksActionButton } from "./links";
import { RelationActionButton } from "./relations";
import { SubIssuesActionButton } from "./sub-issues";
import { IssueDetailWidgetButton } from "./widget-button";
import { AddsEntries } from "./widget-section";

type Props = {
  issueId: string;
};

export function IssueDetailWidgetActionButtons(props: Props) {
  const { issueId } = props;
  // translation
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AddsEntries entries="sub-issues">
        <SubIssuesActionButton
          issueId={issueId}
          customButton={
            <IssueDetailWidgetButton
              title={t("issue.add.sub_issue")}
              icon={<ViewsOutline className="h-3.5 w-3.5 flex-shrink-0" />}
            />
          }
        />
      </AddsEntries>
      <AddsEntries entries="relations">
        <RelationActionButton
          customButton={
            <IssueDetailWidgetButton
              title={t("issue.add.relation")}
              icon={<RelationsOutline className="h-3.5 w-3.5 flex-shrink-0" />}
            />
          }
        />
      </AddsEntries>
      <AddsEntries entries="links">
        <IssueLinksActionButton
          customButton={
            <IssueDetailWidgetButton
              title={t("issue.add.link")}
              icon={<LinkOutline className="h-3.5 w-3.5 flex-shrink-0" />}
            />
          }
        />
      </AddsEntries>
    </div>
  );
}
