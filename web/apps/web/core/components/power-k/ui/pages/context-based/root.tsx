/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
// local imports
import { usePowerKCycleContextBasedActions } from "./cycle/commands";
import { usePowerKModuleContextBasedActions } from "./module/commands";
import { usePowerKWorkItemContextBasedCommands } from "./work-item/commands";

export const usePowerKContextBasedActions = (): TPowerKCommandConfig[] => {
  const workItemCommands = usePowerKWorkItemContextBasedCommands();
  const cycleCommands = usePowerKCycleContextBasedActions();
  const moduleCommands = usePowerKModuleContextBasedActions();

  return [...workItemCommands, ...cycleCommands, ...moduleCommands];
};
