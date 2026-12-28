/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { Collapsible } from "@makeplane/propel/components/collapsible";
import type { TIssueRelationTypes } from "@nerve/types";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { RelationsCollapsibleContent } from "./content";
import { RelationsCollapsibleTitle } from "./title";
import { RelationActionButton } from "./quick-action-button";

type Props = {
  workspaceSlug: string;
  issueId: string;
  /** Those nerve has given: the section is of what has been read. */
  relations: Record<TIssueRelationTypes, string[]>;
  disabled?: boolean;
};

export const RelationsCollapsible = observer(function RelationsCollapsible(props: Props) {
  const { workspaceSlug, issueId, relations, disabled = false } = props;
  // store hooks
  const { openWidgets, toggleOpenWidget } = useIssueDetail();
  // derived values
  const isCollapsibleOpen = openWidgets.includes("relations");

  return (
    <Collapsible
      open={isCollapsibleOpen}
      onOpenChange={() => toggleOpenWidget("relations")}
      trigger={<RelationsCollapsibleTitle issueId={issueId} />}
      trailing={isCollapsibleOpen && !disabled ? <RelationActionButton issueId={issueId} /> : undefined}
    >
      <RelationsCollapsibleContent
        workspaceSlug={workspaceSlug}
        issueId={issueId}
        relations={relations}
        disabled={disabled}
      />
    </Collapsible>
  );
});
