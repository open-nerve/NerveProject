/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useLayoutEffect } from "react";
import { observer } from "mobx-react";
// hooks
import { usePowerK } from "@/hooks/store/use-power-k";
import { useParams } from "react-router";
// local imports
import { RegisteredCommands } from "./config/registered-commands";
import { GlobalShortcutsProvider } from "./global-shortcuts";
import { ProjectsAppPowerKCommandsList } from "./ui/modal/commands-list";
import { ProjectsAppPowerKModalWrapper } from "./ui/modal/wrapper";
import { usePaletteContext } from "./use-palette-context";

type Props = {
  /** Whether the page has the app's sidebar, which a command, and its shortcut, opens and closes. */
  hasSidebar?: boolean;
};

/**
 * Projects App PowerK provider
 */
export const ProjectsAppPowerKProvider = observer(function ProjectsAppPowerKProvider({ hasSidebar = false }: Props) {
  // router
  const { workspaceSlug, projectId: routerProjectId, workItem: workItemIdentifier } = useParams();
  // store hooks
  const { isPowerKModalOpen, togglePowerKModal } = usePowerK();
  const closePalette = useCallback(() => togglePowerKModal(false), [togglePowerKModal]);
  const context = usePaletteContext(closePalette);
  // The store outlives this host and the host survives project/item route changes. Retire its palette before the
  // new route paints, including Back to the previous route. Use route identity, not asynchronously loaded detail.
  useLayoutEffect(
    () => () => togglePowerKModal(false),
    [workspaceSlug, routerProjectId, workItemIdentifier, togglePowerKModal]
  );

  return (
    <>
      <RegisteredCommands hasSidebar={hasSidebar} />
      <GlobalShortcutsProvider context={context} />
      <ProjectsAppPowerKModalWrapper
        commandsListComponent={ProjectsAppPowerKCommandsList}
        context={context}
        isOpen={isPowerKModalOpen}
        onClose={closePalette}
      />
    </>
  );
});
