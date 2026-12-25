/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Command } from "cmdk";
import { observer } from "mobx-react";

import { useRouteWorkspace } from "@/hooks/use-route-workspace";
import { ProfileAvatar } from "@/components/assets/profile-image";
import { useFormerMembers } from "@/components/dropdowns/member/listed-members";
// hooks
import { useMember } from "@/hooks/store/use-member";
// local imports
import { PowerKModalCommandItem } from "../ui/modal/command-item";

type Props = {
  handleSelect: (assigneeId: string) => void;
  /** The project's members, null while they are not read. */
  userIds: string[] | null;
  value: string[];
};

export const PowerKMembersMenu = observer(function PowerKMembersMenu(props: Props) {
  const { handleSelect, userIds, value } = props;
  const imageWorkspace = useRouteWorkspace();
  // store hooks
  const { getUserDetails } = useMember();
  // the menu is on the page only while its list is open
  const { former, takenOff } = useFormerMembers(userIds, value, true);

  return (
    <Command.Group>
      {[...(userIds ?? []), ...former].map((memberId) => {
        const memberDetails = getUserDetails(memberId);
        const isSelected = value.includes(memberId);
        const isTakenOff = takenOff.includes(memberId);
        // one chosen shows without a name too, to be taken off, and once they are
        if (!memberDetails && !isSelected && !isTakenOff) return;
        const name = memberDetails?.display_name ?? "—";

        return (
          <PowerKModalCommandItem
            key={memberId}
            iconNode={
              <ProfileAvatar
                alt={memberDetails?.display_name}
                fallback={memberDetails?.display_name?.[0]?.toUpperCase()}
                source={{ kind: "member", workspaceID: imageWorkspace?.id ?? "", memberID: memberId }}
                size="xs"
              />
            }
            // two members may share a display name: each row is valued by its member, and found by the name
            value={memberId}
            keywords={[name]}
            isSelected={isSelected}
            isDisabled={isTakenOff}
            label={name}
            onSelect={() => handleSelect(memberId)}
          />
        );
      })}
    </Command.Group>
  );
});
