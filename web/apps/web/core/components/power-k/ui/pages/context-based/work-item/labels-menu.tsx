/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve types
import type { Issue, Label } from "@nerve/api-client";
// components
import { PowerKDirectoryRead } from "@/components/power-k/menus/directory-read";
import { PowerKLabelsMenu } from "@/components/power-k/menus/labels";
// hooks
import { useLabel } from "@/hooks/store/use-label";

type Props = {
  handleSelect: (label: Label) => void;
  workItem: Issue;
};

export const PowerKWorkItemLabelsMenu = observer(function PowerKWorkItemLabelsMenu(props: Props) {
  const { handleSelect, workItem } = props;
  // store hooks
  const { fetchProjectLabels, getProjectLabelIds, getLabelById } = useLabel();
  // derived values
  const projectLabelIds = getProjectLabelIds(workItem.project_id);
  const labelsList = projectLabelIds ? projectLabelIds.map((labelId) => getLabelById(labelId)) : undefined;
  const filteredLabelsList = labelsList ? labelsList.filter((label) => !!label) : undefined;

  if (!filteredLabelsList)
    return (
      <PowerKDirectoryRead directory="PROJECT_LABELS" projectId={workItem.project_id} fetch={fetchProjectLabels} />
    );

  return <PowerKLabelsMenu labels={filteredLabelsList} onSelect={handleSelect} value={workItem.label_ids} />;
});
