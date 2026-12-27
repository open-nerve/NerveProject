/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue } from "@nerve/api-client";

import React from "react";
import { observer } from "mobx-react";
// nerve imports

import type { TIssueRelationTypes } from "@nerve/types";
// local imports
import { RelationIssueListItem } from "./issue-list-item";

type Props = {
  workspaceSlug: string;
  issueId: string;
  issueIds: string[];
  relationKey: TIssueRelationTypes;
  openRowDialog: (kind: "update" | "delete", issue: Issue) => void;
  disabled?: boolean;
};

export const RelationIssueList = observer(function RelationIssueList(props: Props) {
  const { workspaceSlug, issueId, issueIds, relationKey, disabled = false, openRowDialog } = props;

  return (
    <div className="relative">
      {issueIds &&
        issueIds.length > 0 &&
        issueIds.map((relationIssueId) => (
          <RelationIssueListItem
            key={relationIssueId}
            workspaceSlug={workspaceSlug}
            issueId={issueId}
            relationKey={relationKey}
            relationIssueId={relationIssueId}
            disabled={disabled}
            openRowDialog={openRowDialog}
          />
        ))}
    </div>
  );
});
