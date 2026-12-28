/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { useState } from "react";
// oxlint-disable-next-line no-restricted-imports -- to retire: another look than the app's tooltip
import { Tooltip } from "@nerve/propel/tooltip";
import type { ICustomSearchSelectOption } from "@nerve/types";
import { CustomSearchSelect } from "../dropdowns";
import { cn } from "@nerve/utils";
import { Breadcrumbs } from "./breadcrumbs";

type TBreadcrumbNavigationSearchDropdownProps = {
  icon?: React.ReactNode;
  title?: string;
  selectedItem: string;
  navigationItems: ICustomSearchSelectOption[];
  /** Said under the items, as why the rest of them could not be read. */
  footer?: React.ReactNode;
  onChange?: (value: string) => void;
  navigationDisabled?: boolean;
  isLast?: boolean;
  handleOnClick?: () => void;
  /** Called each time the list opens: a caller that reads its items only once asked for them reads them then. */
  onOpen?: () => void;
  disableRootHover?: boolean;
  shouldTruncate?: boolean;
};

export function BreadcrumbNavigationSearchDropdown(props: TBreadcrumbNavigationSearchDropdownProps) {
  const {
    icon,
    title,
    selectedItem,
    navigationItems,
    footer,
    onChange,
    navigationDisabled = false,
    isLast = false,
    handleOnClick,
    onOpen,
    shouldTruncate = false,
  } = props;
  // state
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const titleClassName = cn(
    "group flex h-full min-w-0 cursor-pointer items-center gap-2 rounded-sm rounded-r-none px-1.5 py-1 text-13 font-medium text-tertiary",
    {
      "hover:bg-layer-1 hover:text-primary": !isLast,
    }
  );
  const label = (
    <>
      {shouldTruncate && <div className="flex text-tertiary @4xl:hidden">...</div>}
      <div
        className={cn("flex min-w-0 gap-2", {
          "hidden items-center gap-2 @4xl:flex": shouldTruncate,
        })}
      >
        {icon && <Breadcrumbs.Icon>{icon}</Breadcrumbs.Icon>}
        <Breadcrumbs.Label>{title}</Breadcrumbs.Label>
      </div>
    </>
  );

  return (
    <CustomSearchSelect
      onOpen={() => {
        setIsDropdownOpen(true);
        onOpen?.();
      }}
      onClose={() => {
        setIsDropdownOpen(false);
      }}
      options={navigationItems}
      footerOption={footer}
      value={selectedItem}
      onChange={(value: string) => {
        if (value !== selectedItem) {
          onChange?.(value);
        }
      }}
      customButton={
        <>
          <Tooltip tooltipContent={title} position="bottom">
            {/* The crumb is one Tab stop, the select's button, which opens the list; the last crumb's title opens it
                too. An earlier crumb's title goes to its page by a click, for the pointer alone: a button of its own
                may not be in the select's, and the keyboard reaches that page from the sidebar. */}
            {/* oxlint-disable-next-line jsx_a11y/click-events-have-key-events, jsx_a11y/no-static-element-interactions -- as said */}
            <span
              className={titleClassName}
              onClick={
                isLast
                  ? undefined
                  : (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      handleOnClick?.();
                    }
              }
            >
              {label}
            </span>
          </Tooltip>
          <Breadcrumbs.Separator
            className={cn("rounded-r-sm", {
              "bg-layer-1": isDropdownOpen && !isLast,
              "hover:bg-layer-1": !isLast,
            })}
            containerClassName="p-0"
            iconClassName={cn("group-hover:rotate-90 hover:text-primary", {
              "text-primary": isDropdownOpen,
              "rotate-90": isDropdownOpen || isLast,
            })}
            showDivider={!isLast}
          />
        </>
      }
      disabled={navigationDisabled}
      // the last crumb gives way where the row is too short for all of them: its title is cut short, its arrow is not
      className={cn("h-full rounded-sm", { "min-w-0 shrink": isLast })}
      customButtonClassName={cn(
        "group flex h-full cursor-pointer items-center gap-0.5 rounded-sm outline-none hover:bg-surface-2",
        {
          "bg-surface-2": isDropdownOpen,
        }
      )}
    />
  );
}
