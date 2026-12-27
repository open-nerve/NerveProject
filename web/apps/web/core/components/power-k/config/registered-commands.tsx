/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
// hooks
import { usePowerK } from "@/hooks/store/use-power-k";
// local imports
import { useProjectsAppPowerKCommands } from "./commands";

/**
 * Registers the commands of the page, which has the app's sidebar or not. A component of its own, for it renders only
 * as something the commands are made of changes (the route, the language, what their hooks read of the stores), and
 * registers them anew then: the renders of its host, whose palette opens and closes, leave them as they are.
 */
export const RegisteredCommands = observer(function RegisteredCommands({ hasSidebar }: { hasSidebar: boolean }) {
  const { commandRegistry } = usePowerK();
  const commands = useProjectsAppPowerKCommands(hasSidebar);
  useEffect(() => commandRegistry.register(commands), [commandRegistry, commands]);
  return null;
});
