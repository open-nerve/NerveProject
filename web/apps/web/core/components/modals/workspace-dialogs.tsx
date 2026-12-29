/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useMemo } from "react";
import { observer } from "mobx-react";
import { useMatch, useNavigation, useParams } from "react-router";
import { WhereaboutsContext } from "@/components/common/dialogs-of-place";
import { useNumberedWorkItem } from "@/hooks/use-numbered-work-item";
import { ProjectLevelModals } from "./project-level";
import { WorkItemLevelModals } from "./work-item-level";
import { WorkspaceLevelModals } from "./workspace-level";

/**
 * The dialogs that the commands open from any page of the workspace. They are drawn above the layouts of its projects
 * and of its settings, so that one the user writes in on his way from the one to the other stays; each is of the layout
 * it was opened in, and with nothing in it closes on that way (DialogsOfPlace).
 */
export const WorkspaceDialogs = observer(function WorkspaceDialogs({ workspaceSlug }: { workspaceSlug: string }) {
  const { projectId, workItem: identifier } = useParams();
  const isSettings = useMatch("/:workspaceSlug/settings/*") !== null;
  const isOnTheWay = useNavigation().state !== "idle";
  const whereabouts = useMemo(() => ({ isSettings, isOnTheWay }), [isSettings, isOnTheWay]);
  const workItem = useNumberedWorkItem(identifier);
  return (
    <WhereaboutsContext.Provider value={whereabouts}>
      <WorkspaceLevelModals workspaceSlug={workspaceSlug} />
      <ProjectLevelModals workspaceSlug={workspaceSlug} projectId={projectId ?? workItem?.project_id} />
      <WorkItemLevelModals />
    </WhereaboutsContext.Provider>
  );
});
