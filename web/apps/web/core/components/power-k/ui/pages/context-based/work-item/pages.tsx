/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve types
import type { Issue } from "@nerve/api-client";
// components
import type { TPowerKMenuProps } from "@/components/power-k/utils/page";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// local imports
import { PowerKWorkItemAssigneesMenu } from "./assignees-menu";
import { PowerKWorkItemCyclesMenu } from "./cycles-menu";
import { PowerKWorkItemLabelsMenu } from "./labels-menu";
import { PowerKWorkItemModulesMenu } from "./modules-menu";
import { PowerKWorkItemPrioritiesMenu } from "./priorities-menu";
import { PowerKProjectStatesMenu } from "./states-menu";

export type TPowerKWorkItemMenuProps<Choice> = {
  /** The address's workspace. */
  workspaceSlug: string | undefined;
  workItem: Issue;
  handleSelect: (choice: Choice) => void;
};

/** The page of a work item's command: Menu, of the work item the address names; nothing while the store has it not. */
function workItemPage<Choice>(Menu: ComponentType<TPowerKWorkItemMenuProps<Choice>>) {
  return observer(function PowerKWorkItemPage({ handleSelect }: TPowerKMenuProps<Choice>) {
    // navigation
    const { workspaceSlug, workItem: identifier } = useParams();
    // store hooks
    const {
      issue: { getIssueById, getIssueIdByIdentifier },
    } = useIssueDetail();
    // derived values
    const id = identifier ? getIssueIdByIdentifier(identifier) : undefined;
    const workItem = id ? getIssueById(id) : undefined;

    if (!workItem) return null;
    return <Menu workspaceSlug={workspaceSlug} workItem={workItem} handleSelect={handleSelect} />;
  });
}

export const PowerKWorkItemStatePage = workItemPage(PowerKProjectStatesMenu);
export const PowerKWorkItemPriorityPage = workItemPage(PowerKWorkItemPrioritiesMenu);
export const PowerKWorkItemAssigneesPage = workItemPage(PowerKWorkItemAssigneesMenu);
export const PowerKWorkItemCyclePage = workItemPage(PowerKWorkItemCyclesMenu);
export const PowerKWorkItemModulesPage = workItemPage(PowerKWorkItemModulesMenu);
export const PowerKWorkItemLabelsPage = workItemPage(PowerKWorkItemLabelsMenu);
