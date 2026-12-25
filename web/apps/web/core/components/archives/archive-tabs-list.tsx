/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { NavLink, useParams } from "react-router";
import { useTranslation } from "@nerve/i18n";
// types
import type { Project } from "@nerve/api-client";
// hooks
import { useProject } from "@/hooks/store/use-project";

const ARCHIVES_TAB_LIST: {
  key: string;
  i18n_label: string;
  shouldRender: (projectDetails: Project) => boolean;
}[] = [
  {
    key: "issues",
    i18n_label: "work_items",
    shouldRender: () => true,
  },
  {
    key: "cycles",
    i18n_label: "cycles",
    shouldRender: (projectDetails) => projectDetails.cycle_view,
  },
  {
    key: "modules",
    i18n_label: "modules",
    shouldRender: (projectDetails) => projectDetails.module_view,
  },
];

export const ArchiveTabsList = observer(function ArchiveTabsList() {
  const { t } = useTranslation();
  // router
  const { workspaceSlug, projectId } = useParams();
  // store hooks
  const { getProjectById } = useProject();

  // derived values
  if (!projectId) return null;
  const projectDetails = getProjectById(projectId);
  if (!projectDetails) return null;

  return (
    <>
      {ARCHIVES_TAB_LIST.map(
        (tab) =>
          tab.shouldRender(projectDetails) && (
            <NavLink key={tab.key} to={`/${workspaceSlug}/projects/${projectId}/archives/${tab.key}`}>
              {({ isActive }) => (
                <span
                  className={`flex min-w-min flex-shrink-0 border-b-2 px-4 py-4 text-13 font-medium whitespace-nowrap outline-none ${
                    isActive
                      ? "border-accent-strong text-accent-primary"
                      : "border-transparent text-tertiary hover:border-subtle hover:text-placeholder"
                  }`}
                >
                  {t(tab.i18n_label)}
                </span>
              )}
            </NavLink>
          )
      )}
    </>
  );
});
