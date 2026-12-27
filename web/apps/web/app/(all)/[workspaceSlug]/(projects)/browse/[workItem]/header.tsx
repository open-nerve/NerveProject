/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import { AppHeader } from "@/components/core/app-header";
import { ProjectTabsRow } from "@/components/navigation/project-tabs-row";
// local components
import { WorkItemDetailsHeader } from "./work-item-header";

type TProps = {
  workspaceSlug: string;
  issueId: string | undefined;
  projectId: string | undefined;
};

export function ProjectWorkItemDetailsHeader({ workspaceSlug, issueId, projectId }: TProps) {
  return (
    <>
      <ProjectTabsRow workspaceSlug={workspaceSlug} projectId={projectId} />
      <AppHeader
        header={<WorkItemDetailsHeader workspaceSlug={workspaceSlug} issueId={issueId} projectId={projectId} />}
      />
    </>
  );
}
