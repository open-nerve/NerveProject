/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// hooks
import { usePowerK } from "@/hooks/store/use-power-k";
// lib
import type { TPowerKCommandConfig, TPowerKContext } from "@/lib/power-k/types";
// local imports
import { CommandRenderer } from "../renderer/command";

type Props = {
  context: TPowerKContext;
  onCommandSelect: (command: TPowerKCommandConfig) => void;
};

export const PowerKModalDefaultPage = observer(function PowerKModalDefaultPage(props: Props) {
  const { context, onCommandSelect } = props;
  // store hooks
  const { commandRegistry } = usePowerK();
  // Get commands to display
  const commands = commandRegistry.getVisibleCommands(context).filter((command) => !command.isShortcutOnly);

  return <CommandRenderer context={context} commands={commands} onCommandSelect={onCommandSelect} />;
});
