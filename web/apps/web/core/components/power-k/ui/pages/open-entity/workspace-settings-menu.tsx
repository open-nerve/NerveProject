/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve types
import { WORKSPACE_SETTINGS } from "@nerve/constants";
// components
import { useTranslation } from "@nerve/i18n";
import { PowerKSettingsMenu } from "@/components/power-k/menus/settings";
import { WORKSPACE_SETTINGS_ICONS } from "@/components/settings/workspace/sidebar/item-icon";
import type { TPowerKMenuProps } from "@/components/power-k/utils/page";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
import { isOpenTo } from "@/lib/permissions";

export const PowerKOpenWorkspaceSettingsMenu = observer(function PowerKOpenWorkspaceSettingsMenu(
  props: TPowerKMenuProps<string>
) {
  const { context, handleSelect } = props;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getWorkspaceRoleByWorkspaceSlug } = useUserPermissions();
  // derived values
  const settingsList = Object.values(WORKSPACE_SETTINGS).filter(
    (setting) =>
      context.params.workspaceSlug && isOpenTo(setting, getWorkspaceRoleByWorkspaceSlug(context.params.workspaceSlug))
  );
  const settingsListWithIcons = settingsList.map(({ key, href, i18n_label }) => ({
    key,
    href,
    label: t(i18n_label),
    icon: WORKSPACE_SETTINGS_ICONS[key],
  }));

  return <PowerKSettingsMenu settings={settingsListWithIcons} onSelect={(setting) => handleSelect(setting.href)} />;
});
