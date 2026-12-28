/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { ArchiveOutline, CyclesOutline, ModuleOutline, WorkItemsOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { useTranslation } from "@nerve/i18n";
import { EIssuesStoreType } from "@nerve/types";
// ui
import { Breadcrumbs, Header } from "@nerve/ui";
// components
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
// hooks
import { useIssues } from "@/hooks/store/use-issues";
import { useProject } from "@/hooks/store/use-project";
import { useNavigate } from "react-router";
import { usePlatformOS } from "@/hooks/use-platform-os";
// components
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";

type TProps = {
  workspaceSlug: string;
  projectId: string;
  activeTab: "issues" | "cycles" | "modules";
};

const PROJECT_ARCHIVES_BREADCRUMB_LIST: {
  [key: string]: {
    i18n_label: string;
    icon: React.FC<React.SVGAttributes<SVGElement>>;
  };
} = {
  issues: {
    i18n_label: "work_items",
    icon: WorkItemsOutline,
  },
  cycles: {
    i18n_label: "cycles",
    icon: CyclesOutline,
  },
  modules: {
    i18n_label: "modules",
    icon: ModuleOutline,
  },
};

export const ProjectArchivesHeader = observer(function ProjectArchivesHeader(props: TProps) {
  const { activeTab, workspaceSlug, projectId } = props;
  const { t } = useTranslation();
  // router
  const navigate = useNavigate();
  // store hooks
  const { issues } = useIssues(EIssuesStoreType.ARCHIVED);
  const { loader } = useProject();
  // hooks
  const { isMobile } = usePlatformOS();

  // the project's archived work items as nerve counts them, grouped or not, while the current list is the project's
  // (P7c R10)
  const issueCount = issues.pageTotal(workspaceSlug, projectId);

  const activeTabBreadcrumbDetail =
    PROJECT_ARCHIVES_BREADCRUMB_LIST[activeTab as keyof typeof PROJECT_ARCHIVES_BREADCRUMB_LIST];

  return (
    <Header>
      <Header.LeftItem>
        <div className="flex items-center gap-2.5">
          <Breadcrumbs onBack={() => navigate(-1)} isLoading={loader === "init-loader"}>
            <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  href={`/${workspaceSlug}/projects/${projectId}/archives/issues`}
                  label={t("archives")}
                  icon={<ArchiveOutline className="h-4 w-4 text-tertiary" />}
                />
              }
            />
            {activeTabBreadcrumbDetail && (
              <Breadcrumbs.Item
                component={
                  <BreadcrumbLink
                    label={t(activeTabBreadcrumbDetail.i18n_label)}
                    icon={<activeTabBreadcrumbDetail.icon className="h-4 w-4 text-tertiary" />}
                  />
                }
              />
            )}
          </Breadcrumbs>
          {activeTab === "issues" && issueCount && issueCount > 0 ? (
            <Tooltip
              label={t("issue.archive.project_count", { count: issueCount })}
              layout="stacked"
              side="bottom"
              disabled={isMobile}
            >
              <span className="flex flex-shrink-0 cursor-default items-center justify-center rounded-xl bg-accent-primary/20 px-2.5 py-0.5 text-center text-11 font-semibold text-accent-primary">
                {issueCount}
              </span>
            </Tooltip>
          ) : null}
        </div>
      </Header.LeftItem>
    </Header>
  );
});
