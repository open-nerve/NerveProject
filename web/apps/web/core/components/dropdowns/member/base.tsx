/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useState, type ComponentType, type SVGProps, type ReactNode } from "react";
import { useParams } from "react-router";
import { useTranslation } from "@nerve/i18n";
import { ProfileAvatar } from "@/components/assets/profile-image";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
import { ChevronDownOutline, DeactivatedUserOutline } from "@makeplane/propel/icons";
// nerve imports
import { EPillSize, EPillVariant, Pill } from "@nerve/propel/pill";
import type { MemberUser } from "@nerve/api-client";
import type { ICustomSearchSelectOption } from "@nerve/types";
import { CustomSearchSelect } from "@nerve/ui";
// helpers
import { cn, sortByCurrentUserThenSelected } from "@nerve/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { DropdownButton } from "../buttons";
import { BUTTON_VARIANTS_WITH_TEXT } from "../constants";
import { ButtonAvatars } from "./avatar";
import { useFormerMembers } from "./listed-members";
import type { MemberDropdownProps } from "./types";

type TMemberDropdownBaseProps = {
  getUserDetails: (userId: string) => MemberUser | undefined;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  memberIds?: string[];
  isInitializing?: boolean;
  readStatus?: ReactNode;
  onClose?: () => void;
  onDropdownOpen?: () => void;
  optionsClassName?: string;
  renderByDefault?: boolean;
} & MemberDropdownProps;

/** One native trigger stays mounted for both keyboard and pointer users; the select mounts its panel on demand. */
export const MemberDropdownBase = observer(function MemberDropdownBase(props: TMemberDropdownBaseProps) {
  const { t } = useTranslation();
  const {
    buttonClassName,
    buttonContainerClassName,
    buttonVariant,
    busy,
    changing,
    className = "",
    disabled = false,
    dropdownArrow = false,
    dropdownArrowClassName = "",
    getUserDetails,
    hideIcon = false,
    icon,
    invalid,
    describedBy,
    memberIds,
    onClose,
    onDropdownOpen,
    optionsClassName = "",
    placeholder = t("members"),
    placement,
    renderByDefault = true,
    showTooltip = false,
    showUserDetails = false,
    tabIndex,
    tooltipContent,
    value,
  } = props;
  const imageWorkspace = useRouteWorkspace();
  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const { data: currentUser } = useUser();
  const {
    workspace: { isUserSuspended },
  } = useMember();
  const { isMobile } = usePlatformOS();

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

  // Presentation content inside the select's stable native trigger.
  const button = (
    <DropdownButton
      presentation
      disabled={disabled}
      // shown as active while the list is open (Headless UI's data-open on the select's button)
      className={cn("text-11 group-data-open:bg-layer-transparent-active", buttonClassName)}
      isActive={false}
      tooltipHeading={placeholder}
      tooltipContent={tooltipContent ?? `${picked} ${picked !== 1 ? t("assignees") : t("assignee")}`}
      showTooltip={showTooltip}
      variant={buttonVariant}
      renderToolTipByDefault={renderByDefault}
      tabIndex={tabIndex}
    >
      {!BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && <span className="sr-only">{placeholder}</span>}
      {!hideIcon && <ButtonAvatars userIds={value} icon={icon} />}
      {BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) && (
        <span className="flex-grow truncate text-left text-body-xs-medium leading-5">{getDisplayName()}</span>
      )}
      {dropdownArrow && (
        <ChevronDownOutline className={cn("h-2.5 w-2.5 flex-shrink-0", dropdownArrowClassName)} aria-hidden="true" />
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
            {suspended && (
              <Pill variant={EPillVariant.DEFAULT} size={EPillSize.XS} className="border-none">
                {t("workspace_settings.settings.members.suspended")}
              </Pill>
            )}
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
    <CustomSearchSelect
      {...selection}
      options={props.isInitializing ? undefined : props.readStatus ? [] : options}
      footerOption={props.readStatus}
      onOpen={() => {
        setIsOpen(true);
        onDropdownOpen?.();
      }}
      onClose={() => {
        setIsOpen(false);
        onClose?.();
      }}
      busy={busy}
      disabled={disabled}
      // as one of a form's fields, its button is refused and described by the field's message
      invalid={invalid}
      describedBy={describedBy}
      // Tab stops at the select's native trigger once; DropdownButton is its presentation content.
      tabIndex={tabIndex}
      placement={placement}
      // As before the select was under it: the dropdown shrinks in its row (an intake row's assignees), and its
      // button has no hover tint of its own behind the DropdownButton's (several callers turn that one off).
      className={cn("h-full shrink", className)}
      customButtonClassName={cn(
        "clickable group block h-full w-auto max-w-full outline-none hover:bg-transparent",
        buttonContainerClassName
      )}
      // the list's width, and the z-index a caller gives it
      optionsClassName={cn("w-48", optionsClassName)}
      searchPlaceholder={t("search")}
      noResultsMessage={props.readStatus ? "" : t("no_matching_results")}
      loadingMessage={t("loading")}
      // on a phone the search takes no focus as the list opens: the keyboard would cover the list
      focusSearchOnOpen={!isMobile}
      // the list keeps 12 pixels inside the window
      popperModifiers={[{ name: "preventOverflow", options: { padding: 12 } }]}
      customButton={button}
    />
  );
});
