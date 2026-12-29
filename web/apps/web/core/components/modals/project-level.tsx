/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, type ReactNode } from "react";
import { observer } from "mobx-react";
// components
import { DialogsOfPlace } from "@/components/common/dialogs-of-place";
import { CycleCreateUpdateModal } from "@/components/cycles/modal";
import { CreateUpdateModuleModal } from "@/components/modules/modal";
import { CreateUpdateViewModal } from "@/components/views/modal";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";

type Toggle = (value?: boolean) => void;

/** Draws a dialog, and closes it as it goes itself. */
function ClosesAsItGoes({ toggle, children }: { toggle: Toggle; children: ReactNode }) {
  // before the next project paints, so that a switch, a Back or Forward too, never opens one project's dialog in another
  // (v0 design 7.7, state keyed by id)
  useLayoutEffect(() => () => toggle(false), [toggle]);
  return children;
}

type DialogProps = {
  /** The project of the user's page; none on a page of no project. */
  projectId: string | undefined;
  isOpen: boolean;
  /** Opens and closes it, in the command palette's store, which outlives the project. */
  toggle: Toggle;
  /** Draws it, of the project it was opened in. */
  children: (dialog: { projectId: string; isOpen: boolean; handleClose: () => void }) => ReactNode;
};

/** One dialog of a project. Each is of a place of its own: while one stays another project's, the others are the page's. */
function ProjectDialog({ projectId: ofPage, isOpen, toggle, children }: DialogProps) {
  return (
    <DialogsOfPlace place={ofPage} isOpen={isOpen}>
      {(projectId) =>
        projectId && (
          <ClosesAsItGoes toggle={toggle}>
            {children({ projectId, isOpen, handleClose: () => toggle(false) })}
          </ClosesAsItGoes>
        )
      }
    </DialogsOfPlace>
  );
}

/** The dialogs of the page's project that the commands open: a new cycle's, module's and view's. */
export const ProjectLevelModals = observer(function ProjectLevelModals({
  workspaceSlug,
  projectId,
}: Pick<DialogProps, "projectId"> & { workspaceSlug: string }) {
  const palette = useCommandPalette();
  return (
    <>
      <ProjectDialog
        projectId={projectId}
        isOpen={palette.isCreateCycleModalOpen}
        toggle={palette.toggleCreateCycleModal}
      >
        {(dialog) => <CycleCreateUpdateModal {...dialog} workspaceSlug={workspaceSlug} />}
      </ProjectDialog>
      <ProjectDialog
        projectId={projectId}
        isOpen={palette.isCreateModuleModalOpen}
        toggle={palette.toggleCreateModuleModal}
      >
        {(dialog) => <CreateUpdateModuleModal {...dialog} workspaceSlug={workspaceSlug} />}
      </ProjectDialog>
      <ProjectDialog
        projectId={projectId}
        isOpen={palette.isCreateViewModalOpen}
        toggle={palette.toggleCreateViewModal}
      >
        {({ projectId: ofView, ...dialog }) => (
          <CreateUpdateViewModal
            {...dialog}
            workspaceSlug={workspaceSlug}
            container={{ kind: "project", projectId: ofView }}
          />
        )}
      </ProjectDialog>
    </>
  );
});
