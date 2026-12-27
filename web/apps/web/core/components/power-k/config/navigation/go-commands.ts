/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import {
  ActivityOutline,
  ArchiveOutline,
  CyclesOutline,
  EditOutline,
  HomeOutline,
  InboxOutline,
  IntakeOutline,
  ModuleOutline,
  ProjectsOutline,
  SettingsOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
// components
import { handlePowerKNavigate } from "@/components/power-k/utils/navigation";
// hooks
import { useUser } from "@/hooks/store/user";
// lib
import type { TPowerKCommandConfig } from "@/lib/power-k/types";
// local imports
import { useNavigationOffers } from "./use-navigation-offers";

/** The commands that go to one of the app's pages, in the palette's order. */
export const usePowerKGoCommands = (): TPowerKCommandConfig[] => {
  const { data: currentUser } = useUser();
  const offered = useNavigationOffers();

  return [
    // User-Level Navigation
    {
      id: "nav_home",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_home",
      icon: HomeOutline,
      keySequence: "gh",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "nav_inbox",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_inbox",
      icon: InboxOutline,
      keySequence: "gx",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "notifications"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "nav_your_work",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_your_work",
      icon: ActivityOutline,
      keySequence: "gy",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "profile", currentUser?.id]),
      isEnabled: offered.toWorkspaceMember,
      isVisible: offered.toWorkspaceMember,
      closeOnSelect: true,
    },
    // Project-Level Navigation (Only visible in project context)
    {
      id: "nav_project_work_items",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_work_items",
      icon: WorkItemsOutline,
      keySequence: "gi",
      action: (ctx) =>
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "issues"]),
      isEnabled: offered.inProject,
      isVisible: offered.inProject,
      closeOnSelect: true,
    },
    {
      id: "nav_project_cycles",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_cycles",
      icon: CyclesOutline,
      keySequence: "gc",
      action: (ctx) =>
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "cycles"]),
      isEnabled: offered.cycles,
      isVisible: offered.cycles,
      closeOnSelect: true,
    },
    {
      id: "nav_project_modules",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_modules",
      icon: ModuleOutline,
      keySequence: "gm",
      action: (ctx) =>
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "modules"]),
      isEnabled: offered.modules,
      isVisible: offered.modules,
      closeOnSelect: true,
    },
    {
      id: "nav_project_views",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_views",
      icon: WorkItemsOutline,
      keySequence: "gv",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "views"]),
      isEnabled: offered.views,
      isVisible: offered.views,
      closeOnSelect: true,
    },
    {
      id: "nav_project_intake",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_intake",
      icon: IntakeOutline,
      keySequence: "gk",
      action: (ctx) =>
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "intake"]),
      isEnabled: offered.intake,
      isVisible: offered.intake,
      closeOnSelect: true,
    },
    {
      id: "nav_project_settings",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_settings",
      icon: SettingsOutline,
      keySequence: "gs",
      action: (ctx) =>
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "settings", "projects", ctx.params.projectId]),
      isEnabled: offered.inProject,
      isVisible: offered.inProject,
      closeOnSelect: true,
    },
    {
      id: "nav_project_archives",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_project_archives",
      icon: ArchiveOutline,
      keySequence: "gr",
      action: (ctx) =>
        handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", ctx.params.projectId, "archives", "issues"]),
      isEnabled: offered.toProjectMember,
      isVisible: offered.toProjectMember,
      closeOnSelect: true,
    },
    // Navigate to workspace-level pages
    {
      id: "nav_all_workspace_work_items",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_all_workspace_work_items",
      icon: WorkItemsOutline,
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "workspace-views", "all-issues"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "nav_assigned_workspace_work_items",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_assigned_workspace_work_items",
      icon: WorkItemsOutline,
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "workspace-views", "assigned"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "nav_created_workspace_work_items",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_created_workspace_work_items",
      icon: WorkItemsOutline,
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "workspace-views", "created"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "nav_subscribed_workspace_work_items",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_subscribed_workspace_work_items",
      icon: WorkItemsOutline,
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "workspace-views", "subscribed"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    {
      id: "nav_workspace_settings",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_workspace_settings",
      icon: SettingsOutline,
      keySequence: "gs",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "settings"]),
      isEnabled: offered.outsideProject,
      isVisible: offered.outsideProject,
      closeOnSelect: true,
    },
    {
      id: "nav_workspace_drafts",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_workspace_drafts",
      icon: EditOutline,
      keySequence: "gj",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "drafts"]),
      isEnabled: offered.toWorkspaceMember,
      isVisible: offered.toWorkspaceMember,
      closeOnSelect: true,
    },
    {
      id: "nav_workspace_archives",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_workspace_archives",
      icon: ArchiveOutline,
      keySequence: "gr",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects", "archives"]),
      isEnabled: offered.toWorkspaceMemberOutsideProject,
      isVisible: offered.toWorkspaceMemberOutsideProject,
      closeOnSelect: true,
    },
    {
      id: "nav_projects_list",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_projects_list",
      icon: ProjectsOutline,
      keySequence: "gp",
      action: (ctx) => handlePowerKNavigate(ctx, [ctx.params.workspaceSlug, "projects"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
    // Account-Level Navigation
    {
      id: "nav_account_settings",
      type: "action",
      group: "navigation",
      i18n_title: "power_k.navigation_actions.nav_account_settings",
      icon: SettingsOutline,
      action: (ctx) => handlePowerKNavigate(ctx, ["settings", "profile", "general"]),
      isEnabled: offered.inWorkspace,
      isVisible: offered.inWorkspace,
      closeOnSelect: true,
    },
  ];
};
