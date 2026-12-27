/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { EUserPermissionsLevel } from "@nerve/constants";
import { EUserPermissions } from "@nerve/types";
import { useTranslation } from "@nerve/i18n";
import { renderFormattedDate } from "@nerve/utils";
import { MemberHeaderColumn } from "@/components/project/member-header-column";
import type { WorkspaceMember } from "@nerve/api-client";
import { AccountTypeColumn, NameColumn } from "@/components/workspace/settings/member-columns";
import { useMember } from "@/hooks/store/use-member";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import type { IMemberFilters } from "@/store/member/utils";

/** The columns of the members of the workspace of workspaceSlug, which the list reads from the page's address. */
export const useMemberColumns = (workspaceSlug: string) => {
  // states
  const [removeMemberModal, setRemoveMemberModal] = useState<WorkspaceMember | null>(null);

  const { data: currentUser } = useUser();
  const { allowPermissions } = useUserPermissions();
  const {
    workspace: { getFilters, updateFilters },
  } = useMember();
  const { language } = useTranslation();

  // derived values
  const filters = getFilters(workspaceSlug);
  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug);

  // oxlint-disable-next-line unicorn/consistent-function-scoping
  const isSuspended = (rowData: WorkspaceMember) => rowData.is_active === false;

  // handlers
  const handleDisplayFilterUpdate = (filterUpdates: Partial<IMemberFilters>) => {
    updateFilters(workspaceSlug, filterUpdates);
  };

  const columns = [
    {
      key: "full_name",
      thRender: () => (
        <MemberHeaderColumn
          property="full_name"
          displayFilters={filters}
          handleDisplayFilterUpdate={handleDisplayFilterUpdate}
        />
      ),
      tdRender: (rowData: WorkspaceMember) => (
        <NameColumn
          rowData={rowData}
          workspaceSlug={workspaceSlug}
          isAdmin={isAdmin}
          currentUser={currentUser}
          setRemoveMemberModal={setRemoveMemberModal}
        />
      ),
    },

    {
      key: "display_name",
      tdRender: (rowData: WorkspaceMember) => (
        <div className={`w-32 ${isSuspended(rowData) ? "text-placeholder" : ""}`}>{rowData.member.display_name}</div>
      ),
      thRender: () => (
        <MemberHeaderColumn
          property="display_name"
          displayFilters={filters}
          handleDisplayFilterUpdate={handleDisplayFilterUpdate}
        />
      ),
    },

    {
      key: "email",
      tdRender: (rowData: WorkspaceMember) => (
        <div className={`w-48 truncate ${isSuspended(rowData) ? "text-placeholder" : ""}`}>{rowData.member.email}</div>
      ),
      thRender: () => (
        <MemberHeaderColumn
          property="email"
          displayFilters={filters}
          handleDisplayFilterUpdate={handleDisplayFilterUpdate}
        />
      ),
    },

    {
      key: "role",
      thRender: () => (
        <MemberHeaderColumn
          property="role"
          displayFilters={filters}
          handleDisplayFilterUpdate={handleDisplayFilterUpdate}
        />
      ),
      tdRender: (rowData: WorkspaceMember) => <AccountTypeColumn rowData={rowData} workspaceSlug={workspaceSlug} />,
    },

    {
      key: "joining_date",
      tdRender: (rowData: WorkspaceMember) =>
        isSuspended(rowData) ? null : <div>{renderFormattedDate(rowData.created_at, language)}</div>,
      thRender: () => (
        <MemberHeaderColumn
          property="joining_date"
          displayFilters={filters}
          handleDisplayFilterUpdate={handleDisplayFilterUpdate}
        />
      ),
    },
  ];
  return { columns, removeMemberModal, setRemoveMemberModal };
};
