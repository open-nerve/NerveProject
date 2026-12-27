/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import {
  CyclesOutline,
  ModuleOutline,
  ProjectsOutline,
  SettingsOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
// components
import { PowerKOpenProjectCyclesMenu } from "@/components/power-k/ui/pages/open-entity/project-cycles-menu";
import { PowerKOpenProjectModulesMenu } from "@/components/power-k/ui/pages/open-entity/project-modules-menu";
import { PowerKOpenProjectSettingsMenu } from "@/components/power-k/ui/pages/open-entity/project-settings-menu";
import { PowerKOpenProjectViewsMenu } from "@/components/power-k/ui/pages/open-entity/project-views-menu";
import { PowerKOpenProjectMenu } from "@/components/power-k/ui/pages/open-entity/projects-menu";
import { PowerKOpenWorkspaceSettingsMenu } from "@/components/power-k/ui/pages/open-entity/workspace-settings-menu";
import { PowerKOpenWorkspaceMenu } from "@/components/power-k/ui/pages/open-entity/workspaces-menu";
import { handlePowerKNavigate } from "@/components/power-k/utils/navigation";
import { pageOf } from "@/components/power-k/utils/page";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
// lib
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
// local imports
import { useNavigationOffers } from "./use-navigation-offers";

/** The commands that open one of what their page lists, from the lowest scope to the highest: in the palette's order. */
export const usePowerKOpenCommands = (): TPowerKCommandConfig[] => {
  const { closeNarrowSidebar } = useAppTheme();
  const offered = useNavigationOffers();

  return [
    {
      id: "open_project_cycle",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_project_cycle",
      icon: CyclesOutline,
      keySequence: "oc",
      i18n_placeholder: "power_k.page_placeholders.open_project_cycle",
      page: pageOf(PowerKOpenProjectCyclesMenu, (cycle, ctx) => {
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "cycles", cycle.id]);
      }),
      isEnabled: offered.cycles,
      isVisible: offered.cycles,
      closeOnSelect: true,
    },
    {
      id: "open_project_module",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_project_module",
      icon: ModuleOutline,
      keySequence: "om",
      i18n_placeholder: "power_k.page_placeholders.open_project_module",
      page: pageOf(PowerKOpenProjectModulesMenu, (module, ctx) => {
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "modules", module.id]);
      }),
      isEnabled: offered.modules,
      isVisible: offered.modules,
      closeOnSelect: true,
    },
    {
      id: "open_project_view",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_project_view",
      icon: WorkItemsOutline,
      keySequence: "ov",
      i18n_placeholder: "power_k.page_placeholders.open_project_view",
      page: pageOf(PowerKOpenProjectViewsMenu, (view, ctx) => {
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "views", view.id]);
      }),
      isEnabled: offered.views,
      isVisible: offered.views,
      closeOnSelect: true,
    },
    {
      id: "open_project_setting",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_project_setting",
      icon: SettingsOutline,
      keySequence: "os",
      i18n_placeholder: "power_k.page_placeholders.open_project_setting",
      page: pageOf(PowerKOpenProjectSettingsMenu, (href, ctx) => {
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "settings", "projects", ctx.params.projectId, href]);
      }),
      isEnabled: offered.inProject,
      isVisible: offered.inProject,
      closeOnSelect: true,
    },
    {
      id: "open_project",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_project",
      icon: ProjectsOutline,
      keySequence: "op",
      i18n_placeholder: "power_k.page_placeholders.open_project",
      page: pageOf(PowerKOpenProjectMenu, (project, ctx) => {
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", project.id, "issues"]);
      }),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "open_workspace_setting",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_workspace_setting",
      icon: SettingsOutline,
      keySequence: "os",
      i18n_placeholder: "power_k.page_placeholders.open_workspace_setting",
      page: pageOf(PowerKOpenWorkspaceSettingsMenu, (href, ctx) => {
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, href]);
      }),
      isEnabled: offered.outsideProject,
      isVisible: offered.outsideProject,
      closeOnSelect: true,
    },
    {
      id: "open_workspace",
      type: "change-page",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.open_workspace",
      icon: ProjectsOutline,
      keySequence: "ow",
      i18n_placeholder: "power_k.page_placeholders.open_workspace",
      page: pageOf(PowerKOpenWorkspaceMenu, (workspace, ctx) => {
        // before going, as the workspace menu does: the other workspace's sidebar is mounted in the very commit that takes
        // this one's away, too soon to find it closed by that
        closeNarrowSidebar();
        handlePowerKNavigate(ctx, [workspace.slug]);
      }),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
  ];
};
