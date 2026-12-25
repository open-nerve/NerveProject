/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import type { TLabelOperations } from "../root";
import { IssueLabelSelect } from "./label-select";

type TIssueLabelSelectRoot = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  values: string[];
  labelOperations: TLabelOperations;
};

export function IssueLabelSelectRoot(props: TIssueLabelSelectRoot) {
  const { workspaceSlug, projectId, issueId, values, labelOperations } = props;

  /** The picker gives all that would be chosen: what was pressed is what differs from those shown. */
  const handleLabel = async (picked: string[]) => {
    const pressed = [...picked.filter((id) => !values.includes(id)), ...values.filter((id) => !picked.includes(id))];
    await Promise.all(pressed.map((id) => labelOperations.change(id, picked.includes(id))));
  };

  return (
    <IssueLabelSelect
      key={JSON.stringify([workspaceSlug, projectId, issueId])}
      changing={labelOperations.changing}
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      issueId={issueId}
      values={values}
      onSelect={handleLabel}
      onAddLabel={labelOperations.create}
    />
  );
}
