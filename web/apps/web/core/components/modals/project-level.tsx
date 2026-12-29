/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect } from "react";
import { observer } from "mobx-react";
// components
import { DialogsOfPlace } from "@/components/common/dialogs-of-place";
import { CycleCreateUpdateModal } from "@/components/cycles/modal";
import { CreateUpdateModuleModal } from "@/components/modules/modal";
import { CreateUpdateViewModal } from "@/components/views/modal";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";

type Props = {
  workspaceSlug: string;
  projectId: string;
};

const ProjectDialogs = observer(function ProjectDialogs({ workspaceSlug, projectId }: Props) {
  // store hooks
  const {
    isCreateCycleModalOpen,
    toggleCreateCycleModal,
    isCreateModuleModalOpen,
    toggleCreateModuleModal,
    isCreateViewModalOpen,
    toggleCreateViewModal,
  } = useCommandPalette();
  // before the next project paints, so that a switch, a Back or Forward too, never opens one project's dialog in another
  // (v0 design 7.7, state keyed by id)
  useLayoutEffect(
    () => () => {
      toggleCreateCycleModal(false);
      toggleCreateModuleModal(false);
      toggleCreateViewModal(false);
    },
    [toggleCreateCycleModal, toggleCreateModuleModal, toggleCreateViewModal]
  );

  return (
    <>
      <CycleCreateUpdateModal
        isOpen={isCreateCycleModalOpen}
        handleClose={() => toggleCreateCycleModal(false)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
      />
      <CreateUpdateModuleModal
        isOpen={isCreateModuleModalOpen}
        handleClose={() => toggleCreateModuleModal(false)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
      />
      <CreateUpdateViewModal
        isOpen={isCreateViewModalOpen}
        handleClose={() => toggleCreateViewModal(false)}
        workspaceSlug={workspaceSlug}
        container={{ kind: "project", projectId }}
      />
    </>
  );
});

/**
 * The dialogs of the page's project that the commands open: a new cycle's, module's and view's. Their open flags are the
 * command palette store's, which outlives the project: they are closed with the project they were opened in.
 */
export const ProjectLevelModals = observer(function ProjectLevelModals({
  workspaceSlug,
  projectId,
}: Pick<Props, "workspaceSlug"> & {
  /** None on a page of no project. */
  projectId: string | undefined;
}) {
  const { isCreateCycleModalOpen, isCreateModuleModalOpen, isCreateViewModalOpen } = useCommandPalette();
  return (
    <DialogsOfPlace
      place={projectId}
      isOpen={isCreateCycleModalOpen || isCreateModuleModalOpen || isCreateViewModalOpen}
    >
      {(opened) => opened && <ProjectDialogs workspaceSlug={workspaceSlug} projectId={opened} />}
    </DialogsOfPlace>
  );
});
