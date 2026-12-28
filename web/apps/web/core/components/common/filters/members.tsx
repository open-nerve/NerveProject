/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// components
import { ProfileAvatar } from "@/components/assets/profile-image";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local imports
import { FilterSection } from "../filter-menu";

type Props = {
  /** What the members filter, in the page's language: a module's lead, or who made a view. */
  title: string;
  appliedFilters: readonly string[] | null | undefined;
  /** Turns the member on, or off if on. */
  handleUpdate: (memberId: string) => void;
  /** The members the filter offers; none until they are read. */
  memberIds: readonly string[] | undefined;
  searchQuery: string;
  /** Whether they show in the order given, rather than those on first, then the caller, then by name. */
  inOrderGiven?: boolean;
};

/** A filter by the members of the workspace or the project: those whose names the search finds, the caller as "you". */
export const FilterMembers = observer(function FilterMembers(props: Props) {
  const { title, appliedFilters, handleUpdate, memberIds, searchQuery, inOrderGiven = false } = props;
  // hooks
  const { t } = useTranslation();
  const workspace = useRouteWorkspace();
  const { getUserDetails } = useMember();
  const { data: currentUser } = useUser();

  const applied = appliedFilters ?? [];
  const members = (memberIds ?? []).flatMap((memberId) => getUserDetails(memberId) ?? []);
  const ordered = inOrderGiven
    ? members
    : sortBy(members, [
        ({ id }) => !applied.includes(id),
        ({ id }) => id !== currentUser?.id,
        ({ display_name }) => display_name.toLowerCase(),
      ]);

  return (
    <FilterSection
      title={title}
      chosen={applied.length}
      searchQuery={searchQuery}
      abridged
      options={ordered.map(({ id, display_name }) => ({
        key: id,
        label: currentUser?.id === id ? t("you") : display_name,
        name: display_name,
        icon: (
          <ProfileAvatar
            alt={display_name}
            fallback={display_name[0]?.toUpperCase()}
            source={{ kind: "member", workspaceID: workspace?.id ?? "", memberID: id }}
            size="xs"
          />
        ),
        checked: applied.includes(id),
        pick: () => handleUpdate(id),
      }))}
    />
  );
});
