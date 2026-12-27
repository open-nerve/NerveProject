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
// components
import { ProjectLevelModals } from "@/components/modals/project-level";
import { WorkItemLevelModals } from "@/components/modals/work-item-level";
import { WorkspaceLevelModals } from "@/components/modals/workspace-level";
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
  const { isPowerKModalOpen, togglePowerKModal, setActivePage } = usePowerK();
  const closePalette = useCallback(() => togglePowerKModal(false), [togglePowerKModal]);
  const context = usePaletteContext(closePalette);
  const { projectId } = context.params;
  // The store outlives this host and the host survives project/item route changes. Retire its palette before the
  // new route paints, including Back to the previous route. Use route identity, not asynchronously loaded detail.
  useLayoutEffect(
    () => () => {
      togglePowerKModal(false);
      setActivePage(null);
    },
    [workspaceSlug, routerProjectId, workItemIdentifier, togglePowerKModal, setActivePage]
  );

  return (
    <>
      <RegisteredCommands hasSidebar={hasSidebar} />
      <GlobalShortcutsProvider context={context} />
      {workspaceSlug && <WorkspaceLevelModals workspaceSlug={workspaceSlug} />}
      {/* keyed by its project: the host closes its dialogs as it goes (ProjectLevelModals) */}
      {workspaceSlug && projectId && (
        <ProjectLevelModals key={projectId} workspaceSlug={workspaceSlug} projectId={projectId} />
      )}
      {workspaceSlug && <WorkItemLevelModals workItemIdentifier={workItemIdentifier} />}
      <ProjectsAppPowerKModalWrapper
        commandsListComponent={ProjectsAppPowerKCommandsList}
        context={context}
        isOpen={isPowerKModalOpen}
        onClose={closePalette}
      />
    </>
  );
});
