/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// nerve imports
import { PROJECT_SETTINGS, WORKSPACE_SETTINGS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type { TProjectSettingsTabs, TWorkspaceSettingsTabs } from "@nerve/types";
import { Breadcrumbs, Header } from "@nerve/ui";
// components
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PROJECT_SETTINGS_ICONS } from "@/components/settings/project/sidebar/item-icon";
import { WORKSPACE_SETTINGS_ICONS } from "@/components/settings/workspace/sidebar/item-icon";

type Props = { scope: "workspace"; tab: TWorkspaceSettingsTabs } | { scope: "project"; tab: TProjectSettingsTabs };

/** The header of a page of a workspace's or a project's settings: its icon and name, as the settings' sidebar has them. */
export function SettingsBreadcrumbHeader(props: Props) {
  const { t } = useTranslation();
  const [{ i18n_label }, Icon] =
    props.scope === "workspace"
      ? [WORKSPACE_SETTINGS[props.tab], WORKSPACE_SETTINGS_ICONS[props.tab]]
      : [PROJECT_SETTINGS[props.tab], PROJECT_SETTINGS_ICONS[props.tab]];

  return (
    <Header>
      <Header.LeftItem>
        <div className="flex items-center gap-2">
          <Breadcrumbs>
            <Breadcrumbs.Item
              component={<BreadcrumbLink label={t(i18n_label)} icon={<Icon className="size-4 text-tertiary" />} />}
            />
          </Breadcrumbs>
        </div>
      </Header.LeftItem>
    </Header>
  );
}
