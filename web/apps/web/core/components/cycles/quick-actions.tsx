/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { PlannedQuickActions, type PlannedQuickActionsProps } from "@/components/planning/planned-quick-actions";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";
// local imports
import { CYCLES } from "./planned-cycles";

/** A cycle's quick actions (P5a spec 2.5; PlannedQuickActions); none while the store does not give the cycle. */
export const CycleQuickActions = observer(function CycleQuickActions(
  props: PlannedQuickActionsProps & { cycleId: string }
) {
  const { cycleId, ...actions } = props;
  const { getCycleById } = useCycles();
  const cycle = getCycleById(cycleId);
  return cycle ? <PlannedQuickActions domain={CYCLES} planned={cycle} {...actions} /> : null;
});
