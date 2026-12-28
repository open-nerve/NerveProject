/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "react-router";
import type { Issue } from "@nerve/api-client";
import type { IIssueDisplayProperties, IssueChange } from "@nerve/types";
import { useDetailCommand } from "../../issue-detail/use-issue-operations";
import { ROW_PROPERTIES } from "./row-properties";

interface IIssueProperties {
  issue: Issue;
  updateIssue: ((projectId: string | null, issueId: string, data: IssueChange) => Promise<void>) | undefined;
  displayProperties: IIssueDisplayProperties | undefined;
  isReadOnly: boolean;
  className: string;
}

/** The properties the display has on, of a list's row or a board's card. */
export const IssueProperties = observer(function IssueProperties(props: IIssueProperties) {
  const { issue, updateIssue, displayProperties, isReadOnly, className } = props;
  const { workspaceSlug } = useParams();
  const run = useDetailCommand(workspaceSlug ?? "", issue.project_id, issue.id);
  const send = async (data: IssueChange) => {
    if (updateIssue) await run(() => updateIssue(issue.project_id, issue.id, data));
  };
  const change = (data: IssueChange) => void send(data).catch(() => undefined);

  if (!displayProperties || !issue.project_id) return null;
  return (
    <div className={className}>
      {Object.entries(ROW_PROPERTIES).map(([key, row]) =>
        row && displayProperties[key as keyof IIssueDisplayProperties] ? (
          <row.Property
            key={key}
            issue={issue}
            shown={displayProperties}
            disabled={isReadOnly}
            send={send}
            change={change}
          />
        ) : null
      )}
    </div>
  );
});
