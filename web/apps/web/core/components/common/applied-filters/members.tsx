/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// components
import { ProfileAvatar } from "@/components/assets/profile-image";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local imports
import { AppliedFilter } from "./applied-filter";

type Props = {
  values: readonly string[];
  handleRemove: (memberId: string) => void;
  className?: string;
  /** What names one the workspace has no more; unsaid, he is left out. */
  formerMember?: string;
};

/** The members a list is filtered by. */
export const AppliedMembersFilters = observer(function AppliedMembersFilters(props: Props) {
  const { values, handleRemove, className, formerMember } = props;
  const workspace = useRouteWorkspace();
  const { getUserDetails } = useMember();

  return values.map((memberId) => {
    const name = getUserDetails(memberId)?.display_name ?? formerMember;
    if (!name) return null;

    return (
      <AppliedFilter
        key={memberId}
        name={name}
        icon={
          <ProfileAvatar
            alt={name}
            fallback={name[0]?.toUpperCase()}
            source={{ kind: "member", workspaceID: workspace?.id ?? "", memberID: memberId }}
            size="2xs"
          />
        }
        onRemove={() => handleRemove(memberId)}
        className={className}
      />
    );
  });
});
