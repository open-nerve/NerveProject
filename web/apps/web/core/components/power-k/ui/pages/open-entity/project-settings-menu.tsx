/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { PROJECT_SETTINGS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { PowerKSettingsMenu } from "@/components/power-k/menus/settings";
import { PROJECT_SETTINGS_ICONS } from "@/components/settings/project/sidebar/item-icon";
import type { TPowerKMenuProps } from "@/components/power-k/utils/page";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
import { isOpenTo } from "@/lib/permissions";

export const PowerKOpenProjectSettingsMenu = observer(function PowerKOpenProjectSettingsMenu(
  props: TPowerKMenuProps<string>
) {
  const { context, handleSelect } = props;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  // derived values
  const settingsList = Object.values(PROJECT_SETTINGS).filter(
    (setting) =>
      context.params.workspaceSlug &&
      context.params.projectId &&
      isOpenTo(
        setting,
        getProjectRoleByWorkspaceSlugAndProjectId(context.params.workspaceSlug, context.params.projectId)
      )
  );
  const settingsListWithIcons = settingsList.map(({ key, href, i18n_label }) => ({
    key,
    href,
    label: t(i18n_label),
    icon: PROJECT_SETTINGS_ICONS[key],
  }));

  return <PowerKSettingsMenu settings={settingsListWithIcons} onSelect={(setting) => handleSelect(setting.href)} />;
});
