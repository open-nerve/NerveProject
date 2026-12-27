/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { WorkspaceRole } from "@nerve/api-client";
import { ROLE_DETAILS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { ChevronDownOutline, DeleteOutline, LinkOutline } from "@makeplane/propel/icons";
import { AlertModalCore, CustomSelect, CustomMenu } from "@nerve/ui";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useCopyInvitationLink } from "@/hooks/use-copy-invitation-link";
// local imports
import { WORKSPACE_ROLES } from "../workspace-roles";
import { useInvitationChanges } from "./use-invitation-changes";

type Props = {
  workspaceSlug: string;
  invitationId: string;
};

export const WorkspaceInvitationsListItem = observer(function WorkspaceInvitationsListItem(props: Props) {
  const { workspaceSlug, invitationId } = props;
  // states
  const [isConfirming, setIsConfirming] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const {
    workspace: { getWorkspaceInvitationDetails },
  } = useMember();
  const { changeRole, remove } = useInvitationChanges();
  const copyLink = useCopyInvitationLink();
  // derived values: the row shows only to an admin (the members page's gate, decision 4), who may change, copy and
  // delete any pending invitation, and delete a declined one, which nerve keeps from being changed or accepted
  const invitationDetails = getWorkspaceInvitationDetails(workspaceSlug, invitationId);

  if (!invitationDetails) return null;

  const declined = invitationDetails.responded_at !== null;

  // while the removal is out the dialog stays, busy; it closes once nerve has made it, and stays if nerve refuses
  const handleRemove = async () => {
    setIsRemoving(true);
    await remove(workspaceSlug, invitationDetails.id, () => setIsConfirming(false));
    setIsRemoving(false);
  };

  return (
    <>
      <AlertModalCore
        isOpen={isConfirming}
        handleClose={() => setIsConfirming(false)}
        handleSubmit={() => void handleRemove()}
        isSubmitting={isRemoving}
        title={t("workspace_settings.settings.members.invitation_remove_title", { email: invitationDetails.email })}
        content={t("workspace_settings.settings.members.invitation_remove_body")}
        primaryButtonText={{ default: t("remove"), loading: t("removing") }}
        secondaryButtonText={t("cancel")}
      />
      <div className="group flex h-full w-full items-center justify-between px-3 py-4 hover:bg-layer-transparent-hover">
        <div className="flex items-center gap-x-4 gap-y-2">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-sm bg-layer-3 p-4 text-tertiary capitalize">
            {(invitationDetails.email ?? "?")[0]}
          </span>
          <div>
            <h4 className="cursor-default text-body-xs-regular">{invitationDetails.email}</h4>
          </div>
        </div>
        <div className="flex items-center gap-2 text-11">
          <div className="flex items-center justify-center rounded-sm bg-label-yellow-bg-strong/20 px-2.5 py-1 text-center text-caption-sm-medium text-label-yellow-text">
            <p>{declined ? t("workspace_settings.settings.members.declined") : t("common.pending")}</p>
          </div>
          {declined ? (
            <span className="px-2 py-0.5 text-caption-sm-medium">
              {t(ROLE_DETAILS[invitationDetails.role].i18n_title)}
            </span>
          ) : (
            <CustomSelect
              customButton={
                <div className="item-center flex gap-1 rounded-sm px-2 py-0.5">
                  <span className="flex items-center rounded-sm text-caption-sm-medium">
                    {t(ROLE_DETAILS[invitationDetails.role].i18n_title)}
                  </span>
                  <span className="grid place-items-center">
                    <ChevronDownOutline className="h-3 w-3" />
                  </span>
                </div>
              }
              value={invitationDetails.role}
              // the select gives the picked option's value: a role's number, of WORKSPACE_ROLES
              onChange={(role: WorkspaceRole) => void changeRole(workspaceSlug, invitationDetails.id, role)}
              placement="bottom-end"
            >
              {WORKSPACE_ROLES.map((role) => (
                <CustomSelect.Option key={role} value={role}>
                  {t(ROLE_DETAILS[role].i18n_title)}
                </CustomSelect.Option>
              ))}
            </CustomSelect>
          )}
          <CustomMenu
            ellipsis
            ariaLabel={t("common.item_options", { name: invitationDetails.email })}
            placement="bottom-end"
            closeOnSelect
          >
            {!declined && (
              <CustomMenu.MenuItem onClick={() => void copyLink(invitationDetails)} className="flex items-center gap-2">
                <LinkOutline className="h-3 w-3" />
                {t("common.actions.copy_link")}
              </CustomMenu.MenuItem>
            )}
            <CustomMenu.MenuItem
              onClick={() => setIsConfirming(true)}
              className="flex items-center gap-2 text-danger-primary"
            >
              <DeleteOutline className="h-3 w-3" />
              {t("common.remove")}
            </CustomMenu.MenuItem>
          </CustomMenu>
        </div>
      </div>
    </>
  );
});
