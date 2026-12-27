/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// lib
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
// local imports
import { usePowerKGoCommands } from "./go-commands";
import { usePowerKOpenCommands } from "./open-commands";

export const usePowerKNavigationCommands = (): TPowerKCommandConfig[] => [
  ...usePowerKOpenCommands(),
  ...usePowerKGoCommands(),
];
