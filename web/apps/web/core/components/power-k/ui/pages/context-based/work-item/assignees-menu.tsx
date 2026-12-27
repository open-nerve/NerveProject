/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve types
import type { Issue } from "@nerve/api-client";
// components
import { PowerKMembersMenu } from "@/components/power-k/menus/members";
// hooks
import { useMember } from "@/hooks/store/use-member";

type Props = {
  handleSelect: (memberId: string) => void;
  workItem: Issue;
};

export const PowerKWorkItemAssigneesMenu = observer(function PowerKWorkItemAssigneesMenu(props: Props) {
  const { handleSelect, workItem } = props;
  // store hooks
  const {
    project: { getProjectMemberIds },
  } = useMember();

  return (
    <PowerKMembersMenu
      projectId={workItem.project_id}
      handleSelect={handleSelect}
      userIds={getProjectMemberIds(workItem.project_id, false)}
      value={workItem.assignee_ids}
    />
  );
});
