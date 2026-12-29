/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import type { Project } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { EmptyStateDetailed } from "@nerve/propel/empty-state";
import { ContentWrapper } from "@nerve/ui";
import { calculateTotalFilters } from "@nerve/utils";
// components
import { ReadGate } from "@/components/common/read-gate";
import { ProjectsLoader } from "@/components/ui/loader/projects-loader";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useProject } from "@/hooks/store/use-project";
import { useProjectFilter } from "@/hooks/store/use-project-filter";
import { useUserPermissions } from "@/hooks/store/user";
import { useDialogs } from "@/hooks/use-dialogs";
import { useShellReads } from "@/hooks/use-shell-reads";
// local imports
import { ArchiveRestoreProjectModal } from "./archive-restore-modal";
import { ProjectCard } from "./card";
import { DeleteProjectModal } from "./delete-project-modal";
import { JoinProjectModal } from "./join-project-modal";
import { useArchivedProjectsFetch } from "./use-archived-projects-fetch";
import type { ProjectDialog } from "./use-project-card-actions";

/**
 * The workspace's projects, each on its card, and the dialogs a card opens of its project: they are the list's, not the
 * card's, so that one stays to say what nerve answers though its change takes the card away.
 */
export const ProjectCardList = observer(function ProjectCardList() {
  // router
  const { workspaceSlug } = useParams();
  // hooks
  const { workspaceProjectIds, filteredProjectIds, getProjectById } = useProject();
  const { projects } = useShellReads();
  const archived = useArchivedProjectsFetch(workspaceSlug);
  const { subject, open, close, isOpen } = useDialogs<ProjectDialog, Project>();
  // as the store has it; deleted, as it was asked for, while its dialog fades out
  const project = subject && (getProjectById(subject.id) ?? subject);

  return (
    <>
      {project && workspaceSlug && (
        <Fragment key={project.id}>
          <JoinProjectModal
            workspaceSlug={workspaceSlug}
            project={project}
            isOpen={isOpen("join")}
            handleClose={close}
          />
          <ArchiveRestoreProjectModal
            workspaceSlug={workspaceSlug}
            projectId={project.id}
            isOpen={isOpen("restore")}
            onClose={close}
            archive={false}
          />
          <DeleteProjectModal project={project} isOpen={isOpen("delete")} onClose={close} />
        </Fragment>
      )}
      <ReadGate
        reads={[projects, archived]}
        held={workspaceProjectIds && filteredProjectIds && { all: workspaceProjectIds, found: filteredProjectIds }}
        loader={<ProjectsLoader />}
      >
        {({ all, found }) => <ProjectCards all={all} found={found} openDialog={open} />}
      </ReadGate>
    </>
  );
});

type CardsProps = {
  /** The workspace's projects that are not archived. */
  all: string[];
  /** Those of them, or of the archived, that the page's filters find, in its order. */
  found: string[];
  openDialog: (dialog: ProjectDialog, project: Project) => void;
};

/** The cards, or why there are none: none in the workspace, none that the filters find. */
const ProjectCards = observer(function ProjectCards({ all, found, openDialog }: CardsProps) {
  // router
  const { workspaceSlug } = useParams();
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { toggleCreateProjectModal } = useCommandPalette();
  const { getProjectById } = useProject();
  const { currentWorkspaceDisplayFilters, currentWorkspaceFilters } = useProjectFilter();
  const { canCreateProject } = useUserPermissions();

  // permissions
  const canPerformEmptyStateActions = canCreateProject(workspaceSlug);

  if (all.length === 0 && !currentWorkspaceDisplayFilters?.archived_projects)
    return (
      <EmptyStateDetailed
        title={t("workspace_projects.empty_state.general.title")}
        description={t("workspace_projects.empty_state.general.description")}
        assetKey="project"
        assetClassName="size-40"
        actions={[
          {
            label: t("workspace_projects.empty_state.general.primary_button.text"),
            onClick: () => {
              toggleCreateProjectModal(true);
            },
            disabled: !canPerformEmptyStateActions,
            variant: "primary",
          },
        ]}
      />
    );

  if (found.length === 0)
    return (
      <EmptyStateDetailed
        title={
          currentWorkspaceDisplayFilters?.archived_projects &&
          calculateTotalFilters(currentWorkspaceFilters ?? {}) === 0
            ? t("workspace_empty_state.projects_archived.title")
            : t("common_empty_state.search.title")
        }
        description={
          currentWorkspaceDisplayFilters?.archived_projects &&
          calculateTotalFilters(currentWorkspaceFilters ?? {}) === 0
            ? t("workspace_empty_state.projects_archived.description")
            : t("common_empty_state.search.description")
        }
        assetKey={
          currentWorkspaceDisplayFilters?.archived_projects &&
          calculateTotalFilters(currentWorkspaceFilters ?? {}) === 0
            ? "archived-work-item"
            : "search"
        }
        assetClassName="size-40"
      />
    );

  return (
    <ContentWrapper>
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
        {found.map((projectId) => {
          const projectDetails = getProjectById(projectId);
          if (!projectDetails) return;
          return <ProjectCard key={projectDetails.id} project={projectDetails} openDialog={openDialog} />;
        })}
      </div>
    </ContentWrapper>
  );
});
