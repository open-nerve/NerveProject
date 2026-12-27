/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "react-router";
import { DirectoryReadError } from "@/components/common/directory-read-error";
import { useDirectoryRead } from "@/hooks/use-directory-read";
import { observer } from "mobx-react";
import type { ComponentType, SVGProps } from "react";
// hooks
import { useMember } from "@/hooks/store/use-member";
// local imports
import { MemberDropdownBase } from "./base";
import type { MemberDropdownProps } from "./types";

type TMemberDropdownProps = {
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  onClose?: () => void;
  optionsClassName?: string;
  projectId?: string;
  renderByDefault?: boolean;
} & MemberDropdownProps;

export const MemberDropdown = observer(function MemberDropdown(props: TMemberDropdownProps) {
  const { projectId } = props;
  const { workspaceSlug } = useParams();
  // store hooks
  const {
    getUserDetails,
    project: { getProjectMemberIds, fetchProjectMembers },
    workspace: { getWorkspaceMemberIds, fetchWorkspaceMembers },
  } = useMember();

  const memberIds = projectId
    ? getProjectMemberIds(projectId, false)
    : workspaceSlug
      ? getWorkspaceMemberIds(workspaceSlug)
      : undefined;
  const read = useDirectoryRead(
    workspaceSlug,
    projectId,
    projectId ? () => fetchProjectMembers(projectId) : (workspace) => fetchWorkspaceMembers(workspace)
  );

  return (
    <MemberDropdownBase
      {...props}
      getUserDetails={getUserDetails}
      memberIds={memberIds ?? []}
      onDropdownOpen={read.load}
      isInitializing={read.loading}
      readStatus={read.error ? <DirectoryReadError error={read.error} retry={read.load} /> : undefined}
    />
  );
});
