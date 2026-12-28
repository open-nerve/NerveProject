/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType } from "react";
import { observer } from "mobx-react";
import { useParams, Link } from "react-router";
import { SettingsOutline, TickOutline, UserPlusOutline } from "@makeplane/propel/icons";
// oxlint-disable-next-line no-restricted-imports -- an entry of the workspaces' menu, with items side by side
import { Menu } from "@headlessui/react";
// nerve imports
import { ROLE_DETAILS, WORKSPACE_SETTINGS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import type { Workspace } from "@nerve/api-client";
import { cn } from "@nerve/utils";

import { WorkspaceLogo } from "../logo";
import { allows, isOpenTo } from "@/lib/permissions";

type TProps = {
  workspace: Workspace;
  activeWorkspace: Workspace | null;
  handleItemClick: () => void;
  handleWorkspaceNavigation: (workspace: Workspace) => void;
};

/**
 * An item of the menu within the current workspace's entry, beside the one that opens the workspace. The pointer raises
 * it, which is too little for the arrows to be seen by: as they mark it, it has the ring of the menu's button.
 */
function EntryAction({
  to,
  Icon,
  children,
}: {
  to: string;
  Icon: ComponentType<{ className: string }>;
  children: string;
}) {
  return (
    <Menu.Item
      as={Link}
      to={to}
      className="relative flex gap-1.5 rounded-md border border-strong bg-layer-2 px-2.5 py-1.5 text-secondary transition-colors data-focus:shadow-raised-100 data-focus:not-hover:outline-1 data-focus:not-hover:-outline-offset-1 data-focus:not-hover:outline-accent-strong data-focus:not-hover:outline-solid"
    >
      <Icon className="my-auto h-4 w-4 flex-shrink-0" />
      <span className="my-auto text-13 font-medium whitespace-nowrap">{children}</span>
    </Menu.Item>
  );
}

const SidebarDropdownItem = observer(function SidebarDropdownItem(props: TProps) {
  const { workspace, activeWorkspace, handleItemClick, handleWorkspaceNavigation } = props;
  // router
  const { workspaceSlug } = useParams();
  // hooks
  const { t } = useTranslation();

  return (
    // The entry shows as the menu marks it, by the arrows as by the pointer (Headless UI's data-focus): a step darker
    // than it rests, the current workspace's too. Its link takes the clicks of all of it (::before) but its actions'.
    <div
      className={cn("relative w-full px-4 py-2", {
        "bg-layer-transparent-active has-data-focus:bg-layer-transparent-selected":
          workspace.id === activeWorkspace?.id,
        "has-data-focus:bg-layer-transparent-hover": workspace.id !== activeWorkspace?.id,
      })}
    >
      <Menu.Item
        as={Link}
        to={`/${workspace.slug}`}
        onClick={() => {
          handleWorkspaceNavigation(workspace);
          handleItemClick();
        }}
        className="block before:absolute before:inset-0"
        id={workspace.id}
      >
        <div className="flex items-center justify-between gap-1 rounded-sm p-1 text-13 text-primary">
          <div className="flex w-[80%] items-center justify-start gap-2.5">
            <WorkspaceLogo
              source={{ kind: "workspace", workspaceID: workspace.id }}
              name={workspace.name}
              classNames="h-8 w-8 border-subtle text-14 font-medium"
            />
            <div className="w-[inherit]">
              <div
                className={`truncate text-left text-13 font-medium text-ellipsis ${workspaceSlug === workspace.slug ? "" : "text-secondary"}`}
              >
                {workspace.name}
              </div>
              <div className="flex w-fit gap-2 text-13 text-tertiary capitalize">
                <span>{t(ROLE_DETAILS[workspace.role].i18n_title)}</span>
                <div className="m-auto h-1 w-1 rounded-full bg-layer-1/50" />
                <span className="capitalize">{t("member", { count: workspace.total_members || 0 })}</span>
              </div>
            </div>
          </div>
          {workspace.id === activeWorkspace?.id ? (
            <span className="flex-shrink-0 p-1">
              <TickOutline className="h-5 w-5 text-primary" />
            </span>
          ) : null}
        </div>
      </Menu.Item>
      {workspace.id === activeWorkspace?.id && (
        <div className="mt-2 mb-1 flex gap-2">
          {isOpenTo(WORKSPACE_SETTINGS.general, workspace.role) && (
            <EntryAction to={`/${workspace.slug}/settings`} Icon={SettingsOutline}>
              {t("settings")}
            </EntryAction>
          )}
          {allows("workspace_invitation.create", workspace.role) && (
            <EntryAction to={`/${workspace.slug}/settings/members`} Icon={UserPlusOutline}>
              {t("workspace_settings.settings.members.invite_members")}
            </EntryAction>
          )}
        </div>
      )}
    </div>
  );
});

export default SidebarDropdownItem;
