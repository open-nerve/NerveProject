/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { WorkspaceRole } from "@nerve/api-client";

export type TProfileSettingsTabs = "general" | "preferences" | "security" | "api-tokens" | "api-calls";

export type TWorkspaceSettingsTabs = "general" | "members" | "webhooks";
export type TWorkspaceSettingsItem = {
  key: TWorkspaceSettingsTabs;
  i18n_label: string;
  href: string;
  access: WorkspaceRole[];
};

export type TProjectSettingsTabs =
  | "general"
  | "members"
  | "features_cycles"
  | "features_modules"
  | "features_views"
  | "features_intake"
  | "states"
  | "labels"
  | "automations";
export type TProjectSettingsItem = {
  key: TProjectSettingsTabs;
  i18n_label: string;
  href: string;
  access: WorkspaceRole[];
};
