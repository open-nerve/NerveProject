/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { PlannedQuickActions, type PlannedQuickActionsProps } from "@/components/planning/planned-quick-actions";
// hooks
import { useModules } from "@/hooks/store/use-modules";
// local imports
import { MODULES } from "./planned-modules";

/** A module's quick actions (P6a spec 2.6; PlannedQuickActions); none while the store does not give the module. */
export const ModuleQuickActions = observer(function ModuleQuickActions(
  props: PlannedQuickActionsProps & { moduleId: string }
) {
  const { moduleId, ...actions } = props;
  const { getModuleById } = useModules();
  const module = getModuleById(moduleId);
  return module ? <PlannedQuickActions domain={MODULES} planned={module} {...actions} /> : null;
});
