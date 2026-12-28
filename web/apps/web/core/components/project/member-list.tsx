/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { SearchOutline } from "@makeplane/propel/icons";
// components
import { ReadGate } from "@/components/common/read-gate";
import { MembersSettingsLoader } from "@/components/ui/loader/settings/members";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUserPermissions } from "@/hooks/store/user";
import { useShellReads } from "@/hooks/use-shell-reads";
// local imports
import { MemberListFiltersDropdown } from "./dropdowns/filters/member-list";
import { ProjectMembersTable } from "./members-table";
import { AddProjectMembersModal } from "./add-project-members-modal";

type TProjectMemberListProps = {
  projectId: string;
  workspaceSlug: string;
};

export const ProjectMemberList = observer(function ProjectMemberList(props: TProjectMemberListProps) {
  const { projectId, workspaceSlug } = props;
  // states
  const [addMembersModal, setAddMembersModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const {
    project: { getFilteredProjectMemberIds, getFilteredProjectMemberDetails, filters },
  } = useMember();
  const { can } = useUserPermissions();
  const reads = useShellReads();

  const { t } = useTranslation();

  // the members of the route's project, by the page's filters and order
  const memberIds = getFilteredProjectMemberIds(projectId);
  const searchedProjectMembers = (memberIds ?? []).filter((userId) => {
    const memberDetails = projectId ? getFilteredProjectMemberDetails(userId, projectId) : null;

    if (!memberDetails) return false;

    const fullName = `${memberDetails?.member.first_name} ${memberDetails?.member.last_name}`.toLowerCase();
    const displayName = memberDetails?.member.display_name.toLowerCase();

    return displayName?.includes(searchQuery.toLowerCase()) || fullName.includes(searchQuery.toLowerCase());
  });

  const memberDetails = searchedProjectMembers?.map((memberId) =>
    projectId ? getFilteredProjectMemberDetails(memberId, projectId) : null
  );

  const isAdmin = can("project_member.add", workspaceSlug, projectId);

  // Handler for role filter updates
  const handleRoleFilterUpdate = (role: string) => {
    if (projectId) {
      const currentFilters = filters.getFilters(projectId);
      const currentRoles = currentFilters?.roles || [];
      const updatedRoles = currentRoles.includes(role)
        ? currentRoles.filter((r) => r !== role)
        : [...currentRoles, role];

      filters.updateFilters(projectId, {
        roles: updatedRoles.length > 0 ? updatedRoles : undefined,
      });
    }
  };

  // Get current role filters
  const appliedRoleFilters = projectId ? filters.getFilters(projectId)?.roles || [] : [];

  return (
    <>
      <AddProjectMembersModal
        isOpen={addMembersModal}
        onClose={() => setAddMembersModal(false)}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
      />
      <div className="flex items-center justify-between gap-4 overflow-x-hidden border-b border-subtle py-2">
        <div className="text-14 font-semibold">{t("common.members")}</div>
        <div className="flex items-center gap-2">
          <div className="flex items-center justify-start gap-1.5 rounded-md border border-subtle bg-surface-1 px-2 py-1 focus-within:border-accent-strong focus-within:ring-2 focus-within:ring-accent-strong/20">
            <SearchOutline className="h-3.5 w-3.5" />
            <input
              className="w-full max-w-[234px] border-none bg-transparent text-13 placeholder:text-placeholder focus:outline-none"
              placeholder={t("search")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <MemberListFiltersDropdown
            appliedFilters={appliedRoleFilters}
            handleUpdate={handleRoleFilterUpdate}
            memberType="project"
          />
          {isAdmin && (
            <Button
              variant="primary"
              onClick={() => {
                setAddMembersModal(true);
              }}
            >
              {t("add_member")}
            </Button>
          )}
        </div>
      </div>
      <ReadGate reads={[reads.members]} held={memberIds} loader={<MembersSettingsLoader />}>
        {() => (
          <div className="divide-y divide-subtle overflow-scroll">
            {searchedProjectMembers.length !== 0 && (
              <ProjectMembersTable
                memberDetails={memberDetails ?? []}
                projectId={projectId}
                workspaceSlug={workspaceSlug}
              />
            )}
            {searchedProjectMembers.length === 0 && (
              <h4 className="mt-16 text-center text-13 text-placeholder">{t("no_matching_members")}</h4>
            )}
          </div>
        )}
      </ReadGate>
    </>
  );
});
