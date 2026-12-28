/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Link } from "react-router";
// nerve imports
import { ProfileAvatar } from "@/components/assets/profile-image";
import { ROLE_DETAILS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Popover } from "@nerve/propel/popover";
import { cn } from "@nerve/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";

type Props = {
  id: string;
  workspaceID: string;
  workspaceSlug: string;
  projectId: string | undefined;
  /** Of the link: no stop of the Tab key in a text that is edited (TCallbackMentionComponentProps). */
  tabIndex?: number;
};

export const EditorUserMention = observer(function EditorUserMention(props: Props) {
  const { id, workspaceID, workspaceSlug, projectId, tabIndex } = props;
  // store hooks
  const { data: currentUser } = useUser();
  const { t } = useTranslation();
  const {
    getUserDetails,
    project: { getProjectMemberDetails },
  } = useMember();
  // derived values
  const userDetails = getUserDetails(id);
  const roleDetails = projectId ? getProjectMemberDetails(id, projectId)?.role : null;
  const profileLink = `/${workspaceSlug}/profile/${id}`;

  if (!userDetails) {
    return (
      <div className="not-prose inline rounded-sm bg-layer-1 px-1 py-0.5 text-tertiary no-underline">
        {t("common.suspended_user")}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "not-prose inline rounded-sm bg-accent-subtle-active px-1 py-0.5 text-accent-primary no-underline",
        {
          "bg-label-yellow-bg text-label-yellow-text": id === currentUser?.id,
        }
      )}
    >
      <Popover delay={100} openOnHover>
        <Popover.HoverTrigger className="inline-block" render={<Link to={profileLink} tabIndex={tabIndex} />}>
          @{userDetails?.display_name}
        </Popover.HoverTrigger>
        <Popover.Panel side="bottom" align="start">
          <div className="w-60 rounded-lg border-[0.5px] border-strong bg-surface-1 p-3 shadow-raised-200">
            <div className="flex items-center gap-3">
              <div className="grid size-10 flex-shrink-0 place-items-center">
                <ProfileAvatar
                  alt={userDetails?.display_name}
                  fallback={userDetails?.display_name?.[0]?.toUpperCase()}
                  source={{ kind: "member", workspaceID: workspaceID, memberID: id }}
                  size="xl"
                />
              </div>
              <div>
                <Link to={profileLink} className="not-prose text-13 font-medium text-primary hover:underline">
                  {userDetails?.first_name} {userDetails?.last_name}
                </Link>
                {roleDetails && <p className="text-11 text-secondary">{t(ROLE_DETAILS[roleDetails].i18n_title)}</p>}
              </div>
            </div>
          </div>
        </Popover.Panel>
      </Popover>
    </div>
  );
});
