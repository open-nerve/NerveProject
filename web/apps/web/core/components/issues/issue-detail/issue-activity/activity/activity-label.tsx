/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// hooks
import { useLabel } from "@/hooks/store/use-label";

type Props = {
  labelId: string | null;
  /** Its name when the row was written. */
  name: string;
};

/** A label in a row of a work item's activity: by its name then, its colour now, black once it is gone. */
export const ActivityLabel = observer(function ActivityLabel({ labelId, name }: Props) {
  const { getLabelById } = useLabel();
  const color = getLabelById(labelId ?? "")?.color ?? "#000000";
  return (
    <Tooltip label={name} layout="stacked">
      <span className="inline-flex w-min max-w-32 flex-shrink-0 cursor-default items-center gap-2 truncate rounded-full border border-strong px-2 py-0.5 text-11 whitespace-nowrap">
        <span
          className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <span className="flex-shrink truncate font-medium text-primary">{name}</span>
      </span>
    </Tooltip>
  );
});
