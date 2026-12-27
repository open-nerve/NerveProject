/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useState } from "react";
import { useParams } from "react-router";
import { useTranslation } from "@nerve/i18n";
import { ProfileAvatar } from "@/components/assets/profile-image";
import { SuspendedTag } from "@/components/common/suspended-tag";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
import { DeactivatedUserOutline } from "@makeplane/propel/icons";
// nerve imports
import type { MemberUser } from "@nerve/api-client";
import type { ICustomSearchSelectOption } from "@nerve/types";
// helpers
import { cn, sortByCurrentUserThenSelected } from "@nerve/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
// local imports
import { DropdownButton } from "../buttons";
import { BUTTON_VARIANTS_WITH_TEXT } from "../constants";
import { PropertySelect, type TPropertySelectProps } from "../property-select";
import { ButtonAvatars } from "./avatar";
import { useFormerMembers } from "./listed-members";
import type { MemberDropdownProps } from "./types";

type TMemberDropdownBaseProps = {
  getUserDetails: (userId: string) => MemberUser | undefined;
  memberIds?: string[];
} & MemberDropdownProps &
  Pick<TPropertySelectProps, "isInitializing" | "onDropdownOpen" | "readStatus">;

/** One native trigger stays mounted for both keyboard and pointer users; the select mounts its panel on demand. */
export const MemberDropdownBase = observer(function MemberDropdownBase(props: TMemberDropdownBaseProps) {
  const { t } = useTranslation();
  const {
    buttonClassName,
    buttonContainerClassName,
    buttonVariant,
    changing,
    dropdownArrow,
    dropdownArrowClassName,
    getUserDetails,
    hideIcon = false,
    icon,
    memberIds,
    onClose,
    onDropdownOpen,
    placeholder = t("members"),
    showTooltip = false,
    showUserDetails = false,
    tooltipContent,
    value,
    ...select
  } = props;
  const imageWorkspace = useRouteWorkspace();
  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const { data: currentUser } = useUser();
  const {
    workspace: { isUserSuspended },
  } = useMember();

  // what the button says: the member picked, how many are, or the placeholder
  const getDisplayName = () => {
    if (Array.isArray(value)) {
      if (value.length === 0) return placeholder;
      if (value.length === 1) return getUserDetails(value[0])?.display_name || placeholder;
      return showUserDetails ? `${value.length} ${t("members").toLocaleLowerCase()}` : "";
    }
    return showUserDetails && value ? getUserDetails(value)?.display_name || placeholder : placeholder;
  };

  const picked = Array.isArray(value) ? value.length : Number(!!value);

  const content = (
    <DropdownButton
      // shown as active while the list is open (Headless UI's data-open on the select's button)
      className={cn("text-11 group-data-open:bg-layer-transparent-active", buttonClassName)}
      tooltipHeading={placeholder}
      tooltipContent={tooltipContent ?? `${picked} ${picked !== 1 ? t("assignees") : t("assignee")}`}
      showTooltip={showTooltip}
      variant={buttonVariant}
      dropdownArrow={dropdownArrow}
      dropdownArrowClassName={dropdownArrowClassName}
    >
      {!BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && <span className="sr-only">{placeholder}</span>}
      {!hideIcon && <ButtonAvatars userIds={value} icon={icon} />}
      {BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && (
        <span className="flex-grow truncate text-left text-body-xs-medium leading-5">{getDisplayName()}</span>
      )}
    </DropdownButton>
  );
  // the value and its handler as the select takes them: one member, or many
  const selection:
    | { multiple: false; value: string | null; onChange: (val: string | null) => void }
    | { multiple: true; value: string[]; onChange: (val: string[]) => void } = props.multiple
    ? { multiple: true, value: props.value, onChange: props.onChange }
    : { multiple: false, value: props.value, onChange: props.onChange };

  const several = Array.isArray(value) ? value : [];
  const [isOpen, setIsOpen] = useState(false);
  const { former, takenOff } = useFormerMembers(memberIds, several, isOpen);
  // the former come first: a pick, which puts its member before those not picked, then moves none of them
  const listed = memberIds && [...former, ...memberIds];
  const options = sortByCurrentUserThenSelected<ICustomSearchSelectOption>(
    listed?.map((userId) => {
      const userDetails = getUserDetails(userId);
      const suspended = isUserSuspended(userId, workspaceSlug);
      return {
        value: userId,
        query: userDetails ? `${userDetails.display_name} ${userDetails.first_name} ${userDetails.last_name}` : "",
        content: (
          <div className="flex items-center gap-2">
            <div className="w-4">
              {suspended ? (
                <DeactivatedUserOutline className="h-3.5 w-3.5 text-placeholder" />
              ) : (
                <ProfileAvatar
                  alt={userDetails?.display_name}
                  fallback={userDetails?.display_name?.[0]?.toUpperCase()}
                  source={{ kind: "member", workspaceID: imageWorkspace?.id ?? "", memberID: userId }}
                  size="xs"
                />
              )}
            </div>
            <span className={cn("flex-grow truncate", suspended ? "text-placeholder" : "")}>
              {currentUser?.id === userId ? t("you") : (userDetails?.display_name ?? "—")}
            </span>
            {suspended && <SuspendedTag className="px-1.5" />}
          </div>
        ),
        // no one suspended is picked, but one who is on it already is taken off it
        disabled: takenOff.includes(userId) || (suspended && !several.includes(userId)) || changing?.has(userId),
      };
    }),
    former.concat(value ?? []),
    currentUser?.id
  );

  return (
    <PropertySelect
      {...select}
      {...selection}
      content={content}
      options={options}
      onDropdownOpen={() => {
        setIsOpen(true);
        onDropdownOpen?.();
      }}
      onClose={() => {
        setIsOpen(false);
        onClose?.();
      }}
      buttonContainerClassName={cn("clickable block w-auto outline-none", buttonContainerClassName)}
    />
  );
});
