/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { Collapsible } from "@makeplane/propel/components/collapsible";
import { useTranslation } from "@nerve/i18n";
// components
import { CountChip } from "@/components/common/count-chip";
import { ReadGate } from "@/components/common/read-gate";
import { MembersSettingsLoader } from "@/components/ui/loader/settings/members";
// hooks
import { useMember } from "@/hooks/store/use-member";
// lib
import { failureOf } from "@/lib/page-read";
// local imports
import { WorkspaceInvitationsListItem } from "./invitations-list-item";
import { WorkspaceMembersListItem } from "./members-list-item";
import { useMembersSettingsFetch } from "./use-members-settings-fetch";

export const WorkspaceMembersList = observer(function WorkspaceMembersList(props: {
  searchQuery: string;
  isAdmin: boolean;
}) {
  const { searchQuery, isAdmin } = props;
  const [showPendingInvites, setShowPendingInvites] = useState<boolean>(true);

  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const {
    workspace: { getMemberships, getSearchedWorkspaceMemberIds, getSearchedWorkspaceInvitationIds },
  } = useMember();
  const { t } = useTranslation();
  const [members, invitations] = useMembersSettingsFetch(workspaceSlug);
  if (!workspaceSlug) return null;

  // the route's workspace's own, not the router store's, which follows the route one commit late
  const memberships = getMemberships(workspaceSlug);
  // derived values
  const searchedMembers = memberships
    ? getSearchedWorkspaceMemberIds(workspaceSlug, searchQuery).map((id) => memberships[id])
    : [];
  const searchedInvitationsIds = getSearchedWorkspaceInvitationIds(workspaceSlug, searchQuery);
  // the active members first, then those whose membership ended, each in the order the filters give
  const memberDetails = [
    ...searchedMembers.filter((member) => member.is_active),
    ...searchedMembers.filter((member) => !member.is_active),
  ];

  const pendingInvites = (
    <span className="text-h5-medium">{t("workspace_settings.settings.members.pending_invites")}</span>
  );
  const failure = failureOf([invitations]);
  const isInvitesListed = !failure?.denied && !!searchedInvitationsIds?.length;

  return (
    <ReadGate reads={[members]} held={memberships} loader={<MembersSettingsLoader />}>
      {() => (
        <>
          <div className="divide-y-[0.5px] divide-subtle overflow-scroll">
            {memberDetails.length > 0 && (
              <WorkspaceMembersListItem workspaceSlug={workspaceSlug} memberDetails={memberDetails} />
            )}
            {searchedInvitationsIds?.length === 0 && memberDetails.length === 0 && (
              <h4 className="mt-16 text-center text-body-xs-regular text-placeholder">{t("no_matching_members")}</h4>
            )}
          </div>
          {/* a gate of its own: nerve gives the invitations to an admin alone, the members to every member */}
          {isAdmin && (
            <div className="pt-4">
              {/* what could not be read, where no list says it */}
              {failure && !isInvitesListed && <div className="py-2">{pendingInvites}</div>}
              <ReadGate reads={[invitations]} held={searchedInvitationsIds}>
                {(invitationIds) =>
                  invitationIds.length > 0 && (
                    <Collapsible
                      open={showPendingInvites}
                      onOpenChange={setShowPendingInvites}
                      trigger={
                        <span className="inline-flex items-center gap-2 py-2">
                          {pendingInvites}
                          <CountChip count={invitationIds.length} className="h-5" />
                        </span>
                      }
                    >
                      <div className="ml-auto items-center gap-1.5 rounded-md bg-surface-1 py-1.5">
                        {invitationIds.map((invitationId) => (
                          <WorkspaceInvitationsListItem
                            key={invitationId}
                            workspaceSlug={workspaceSlug}
                            invitationId={invitationId}
                          />
                        ))}
                      </div>
                    </Collapsible>
                  )
                }
              </ReadGate>
            </div>
          )}
        </>
      )}
    </ReadGate>
  );
});
