/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// nerve imports
import { useOutsideClickDetector } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { IconButton } from "@nerve/propel/icon-button";
import { EditOutline } from "@makeplane/propel/icons";
import { ProfileImage, ProfileImageRetry } from "@/components/assets/profile-image";
import { FirstRead } from "@/components/common/read-gate";
import { Loader } from "@nerve/ui";
import { renderFormattedDate } from "@nerve/utils";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useUser } from "@/hooks/store/user";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { useReread } from "@/lib/overtaken-read";
// local imports
import { useProfileMember } from "./use-profile-member";

export const ProfileSidebar = observer(function ProfileSidebar() {
  // refs
  const ref = useRef<HTMLDivElement>(null);
  // router
  const { userId } = useParams();
  // store hooks
  const workspace = useRouteWorkspace();
  const { data: currentUser } = useUser();
  const { profileSidebarCollapsed, toggleProfileSidebar } = useAppTheme();
  // the state now, for the resize listener, which is added once
  const collapsed = useRef(profileSidebarCollapsed);
  collapsed.current = profileSidebarCollapsed;
  const { toggleProfileSettingsModal } = useCommandPalette();
  const profileMember = useProfileMember(workspace, userId ?? "");
  useReread(profileMember.kind === "loading" ? profileMember.reread : undefined);
  const { t, language } = useTranslation();

  useOutsideClickDetector(ref, () => {
    if (profileSidebarCollapsed === false) {
      if (window.innerWidth < 768) {
        toggleProfileSidebar();
      }
    }
  });

  useEffect(() => {
    const handleToggleProfileSidebar = () => {
      if (window && window.innerWidth < 768) {
        toggleProfileSidebar(true);
      }
      if (window && collapsed.current && window.innerWidth >= 768) {
        toggleProfileSidebar(false);
      }
    };

    window.addEventListener("resize", handleToggleProfileSidebar);
    handleToggleProfileSidebar();
    return () => window.removeEventListener("resize", handleToggleProfileSidebar);
  }, [toggleProfileSidebar]);

  const renderContent = () => {
    if (profileMember.kind === "loading")
      return (
        <Loader className="space-y-7 px-5 py-6">
          <Loader.Item height="52px" width="52px" />
          <div className="space-y-5">
            <Loader.Item height="20px" />
            <Loader.Item height="20px" />
          </div>
        </Loader>
      );
    if (profileMember.kind === "load-failed") return <FirstRead reads={[profileMember.read]} />;
    if (profileMember.kind === "not-a-member")
      return <div className="px-5 py-6 text-13 text-secondary">{t("profile.details.not_a_member")}</div>;
    const userData = profileMember.member;
    return (
      <div className="px-5 py-6">
        <div className="flex items-center gap-4">
          <div className="h-[52px] w-[52px] flex-shrink-0 rounded-sm">
            <ProfileImage
              source={{ kind: "member", workspaceID: workspace?.id ?? "", memberID: userData.id }}
              alt={userData.display_name}
              className="flex h-full w-full items-center justify-center rounded-sm bg-accent-primary object-cover text-on-color capitalize"
              fallback={userData.first_name?.[0]}
            />
          </div>
          <div className="min-w-0">
            <h4 className="truncate text-16 font-semibold">
              {userData.first_name} {userData.last_name}
            </h4>
            <h6 className="truncate text-13 text-secondary">({userData.display_name})</h6>
          </div>
          {currentUser?.id === userId && (
            <div className="ml-auto">
              <IconButton
                variant="secondary"
                icon={EditOutline}
                aria-label={t("common.actions.edit")}
                onClick={() =>
                  toggleProfileSettingsModal({
                    activeTab: "general",
                    isOpen: true,
                  })
                }
              />
            </div>
          )}
        </div>
        <ProfileImageRetry source={{ kind: "member", workspaceID: workspace?.id ?? "", memberID: userData.id }} />
        <div className="mt-6 flex items-center gap-4 text-13">
          <div className="w-2/5 flex-shrink-0 text-secondary">{t("profile.details.joined_on")}</div>
          <div className="w-3/5 font-medium break-words">{renderFormattedDate(profileMember.joinedAt, language)}</div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={ref}
      className="vertical-scrollbar fixed z-5 scrollbar-md h-full w-full shrink-0 overflow-hidden overflow-y-auto border-l border-subtle bg-surface-1 shadow-raised-200 transition-all md:relative md:w-[300px]"
      style={profileSidebarCollapsed ? { marginLeft: `${window?.innerWidth || 0}px` } : {}}
    >
      {renderContent()}
    </div>
  );
});
